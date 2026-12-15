<?php

namespace App\Http\Controllers;

use App\Http\Requests\AssignHeroRequest;
use App\Http\Requests\DraftActionRequest;
use App\Models\Hero;
use App\Models\OverlayMatch;
use App\Services\DraftAnalysisCalculator;
use App\Services\MatchHistoryService;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class DraftController extends Controller
{
    public function assign(AssignHeroRequest $request, OverlayMatch $match): JsonResponse
    {
        $validated = $request->validated();
        $heroId = (int) $validated['hero_id'];
        $sequence = OverlayMatch::draftSequence();

        $result = DB::transaction(function () use ($validated, $heroId, $match, $sequence): array {
            $locked = OverlayMatch::query()->whereKey($match->id)->lockForUpdate()->firstOrFail();
            $draft = $locked->draft_state ?? OverlayMatch::defaultDraftState();
            $activeStep = max(0, min(count($sequence) - 1, (int) ($draft['active_step'] ?? 0)));

            $hasExplicitTarget = isset($validated['team'], $validated['slot_type'], $validated['slot_index']);
            $team = $hasExplicitTarget ? (string) $validated['team'] : $sequence[$activeStep]['team'];
            $slotType = $hasExplicitTarget ? (string) $validated['slot_type'] : $sequence[$activeStep]['type'];
            $slotIndex = $hasExplicitTarget ? (int) $validated['slot_index'] : $sequence[$activeStep]['index'];

            $slotKey = $this->resolveSlotArrayKey($team, $slotType);

            if ($this->isHeroUsedElsewhere($draft, $heroId, $slotKey, $slotIndex)) {
                return ['conflict' => true];
            }

            $draft['history'] = $this->pushSnapshot($draft);
            $draft[$slotKey][$slotIndex] = $heroId;
            $draft['draft_locked'] = false;
            $draft['timer_seconds'] = 30;
            $draft['timer_updated_at'] = ($draft['timer_running'] ?? false) ? now()->toIso8601String() : null;

            if (! $hasExplicitTarget && ($draft['auto_advance'] ?? true) && $activeStep < count($sequence) - 1) {
                $draft['active_step'] = $activeStep + 1;
            }

            $hero = Hero::query()->find($heroId);
            $artworkUrl = $hero?->wallpaper_url;
            $needsArtwork = $hero !== null && empty($hero->wallpaper_url) && $hero->external_id !== null;

            $locked->draft_state = $draft;
            $locked->active_scene = 'draft';
            $locked->last_action = [
                'action_id' => (string) Str::uuid(),
                'kind' => 'draft_assign',
                'team' => $team,
                'slot_type' => $slotType,
                'slot_index' => $slotIndex,
                'hero_id' => $heroId,
                'hero_name' => $hero?->name,
                'hero_role' => $hero?->role,
                'hero_lane' => $hero?->lane,
                'hero_specialty' => $hero?->specialty,
                'hero_portrait_url' => $hero?->portrait_url,
                'hero_artwork_url' => $artworkUrl,
                'hero_voice_pick_url' => $hero?->voice_pick_url,
                'hero_voice_ban_url' => $hero?->voice_ban_url,
                'hero_stats_payload' => $hero?->stats_payload,
                'timestamp' => now()->toIso8601String(),
            ];
            $locked->state_version = $locked->state_version + 1;
            $locked->save();

            return [
                'conflict' => false,
                'needs_artwork' => $needsArtwork,
                'needs_voice' => $hero !== null && empty($hero->voice_pick_url),
                'match' => $locked,
            ];
        });

        if ($result['conflict']) {
            return response()->json([
                'message' => 'Hero ini sudah di-pick atau di-ban pada slot lain di match ini.',
            ], 422);
        }

        /** @var OverlayMatch $updatedMatch */
        $updatedMatch = $result['match'];

        return response()->json([
            'state_version' => $updatedMatch->state_version,
            'needs_artwork' => $result['needs_artwork'],
            'needs_voice' => $result['needs_voice'],
            'match' => $updatedMatch->toOverlayPayload(),
        ]);
    }

    public function action(
        DraftActionRequest $request,
        OverlayMatch $match,
        DraftAnalysisCalculator $calculator,
        MatchHistoryService $history,
    ): JsonResponse {
        $validated = $request->validated();
        $action = (string) $validated['action'];
        $sequenceCount = count(OverlayMatch::draftSequence());

        $updatedMatch = DB::transaction(function () use ($validated, $action, $match, $sequenceCount, $calculator, $history): OverlayMatch {
            $locked = OverlayMatch::query()->whereKey($match->id)->lockForUpdate()->firstOrFail();
            $draft = $locked->draft_state ?? OverlayMatch::defaultDraftState();
            $lastAction = null;

            switch ($action) {
                case 'prev':
                    $draft['active_step'] = max(0, (int) ($draft['active_step'] ?? 0) - 1);
                    $draft['draft_locked'] = false;
                    break;

                case 'next':
                    $draft['active_step'] = min($sequenceCount - 1, (int) ($draft['active_step'] ?? 0) + 1);
                    $draft['draft_locked'] = false;
                    break;

                case 'set_step':
                    $draft['active_step'] = (int) $validated['step'];
                    $draft['draft_locked'] = false;
                    break;

                case 'undo':
                    $history = $draft['history'] ?? [];
                    if ($history !== []) {
                        $previous = array_pop($history);
                        $draft['blue_bans'] = $previous['blue_bans'] ?? [null, null, null, null, null];
                        $draft['red_bans'] = $previous['red_bans'] ?? [null, null, null, null, null];
                        $draft['blue_picks'] = $previous['blue_picks'] ?? [null, null, null, null, null];
                        $draft['red_picks'] = $previous['red_picks'] ?? [null, null, null, null, null];
                        $draft['active_step'] = $previous['active_step'] ?? 0;
                        $draft['history'] = $history;
                    }
                    $draft['draft_locked'] = false;
                    break;

                case 'swap':
                    $team = (string) $validated['team'];
                    $from = (int) $validated['from_index'];
                    $to = (int) $validated['to_index'];
                    $slotKey = $this->resolveSlotArrayKey($team, 'pick');

                    $draft['history'] = $this->pushSnapshot($draft);
                    $temp = $draft[$slotKey][$from] ?? null;
                    $draft[$slotKey][$from] = $draft[$slotKey][$to] ?? null;
                    $draft[$slotKey][$to] = $temp;

                    $lastAction = [
                        'action_id' => (string) Str::uuid(),
                        'kind' => 'draft_swap',
                        'team' => $team,
                        'slot_type' => 'pick',
                        'slot_index' => $to,
                        'timestamp' => now()->toIso8601String(),
                    ];
                    break;

                case 'clear_slot':
                    $team = (string) $validated['team'];
                    $slotType = (string) $validated['slot_type'];
                    $slotIndex = (int) $validated['slot_index'];
                    $slotKey = $this->resolveSlotArrayKey($team, $slotType);

                    $draft['history'] = $this->pushSnapshot($draft);
                    $draft[$slotKey][$slotIndex] = null;
                    $draft['draft_locked'] = false;
                    break;

                case 'reset':
                    $historySnapshot = $this->pushSnapshot($draft);
                    $blueCoach = $draft['blue_coach_name'] ?? '[COACH A]';
                    $redCoach = $draft['red_coach_name'] ?? '[COACH B]';
                    $stageMode = $draft['stage_mode'] ?? 'spotlight';
                    $draftLayout = $draft['draft_layout'] ?? 'classic';
                    $bgmVolume = $draft['bgm_volume'] ?? 0.25;
                    $standbyView = $draft['standby_view'] ?? 'loop';
                    $standbyLoopSeconds = $draft['standby_loop_seconds'] ?? 10;
                    $draft = OverlayMatch::defaultDraftState();
                    $draft['standby_view'] = $standbyView;
                    $draft['standby_loop_seconds'] = $standbyLoopSeconds;
                    $draft['blue_coach_name'] = $blueCoach;
                    $draft['red_coach_name'] = $redCoach;
                    $draft['stage_mode'] = $stageMode;
                    $draft['draft_layout'] = $draftLayout;
                    $draft['bgm_volume'] = $bgmVolume;
                    $draft['history'] = $historySnapshot;
                    $locked->active_scene = 'draft';
                    $history->forgetCurrentGame($locked);
                    break;

                case 'toggle_auto_advance':
                    $draft['auto_advance'] = (bool) $validated['auto_advance'];
                    break;

                case 'timer_start':
                    if (! ($draft['timer_running'] ?? false)) {
                        $draft['timer_running'] = true;
                        $draft['timer_updated_at'] = now()->toIso8601String();
                    }
                    break;

                case 'timer_pause':
                    $draft['timer_seconds'] = $this->computeCurrentTimerSeconds($draft);
                    $draft['timer_running'] = false;
                    $draft['timer_updated_at'] = null;
                    break;

                case 'timer_reset':
                    $draft['timer_seconds'] = 30;
                    $draft['timer_running'] = false;
                    $draft['timer_updated_at'] = null;
                    break;

                case 'complete_draft':
                    $draft['draft_locked'] = true;
                    $draft['timer_seconds'] = 10;
                    $draft['timer_running'] = true;
                    $draft['timer_updated_at'] = now()->toIso8601String();
                    $locked->active_scene = 'analysis';

                    $hasAnyPick = array_filter(
                        array_merge($draft['blue_picks'] ?? [], $draft['red_picks'] ?? []),
                        fn ($id) => is_numeric($id),
                    ) !== [];
                    if ($hasAnyPick) {
                        $locked->analysis_state = $calculator->calculateForMatch($locked, $draft);
                    }

                    $lastAction = [
                        'action_id' => (string) Str::uuid(),
                        'kind' => 'draft_locked',
                        'timestamp' => now()->toIso8601String(),
                    ];
                    $locked->draft_state = $draft;
                    $history->snapshotGame($locked);
                    break;

                case 'reopen_draft':
                    $draft['draft_locked'] = false;
                    $locked->active_scene = 'draft';
                    break;

                case 'set_stage_mode':
                    $draft['stage_mode'] = (string) $validated['stage_mode'];
                    break;

                case 'set_draft_layout':
                    $draft['draft_layout'] = (string) $validated['draft_layout'];
                    break;

                case 'set_bgm_volume':
                    $draft['bgm_volume'] = round(max(0.0, min(1.0, (float) $validated['bgm_volume'])), 2);
                    break;

                case 'set_standby_view':
                    $draft['standby_view'] = (string) $validated['standby_view'];
                    if (isset($validated['standby_loop_seconds'])) {
                        $draft['standby_loop_seconds'] = (int) $validated['standby_loop_seconds'];
                    }
                    break;

                case 'set_scene':
                    $previousScene = $locked->active_scene;
                    $nextScene = (string) $validated['scene'];
                    $locked->active_scene = $nextScene;
                    if ($nextScene === 'draft' && $previousScene === 'standby' && ! ($draft['draft_locked'] ?? false)) {
                        if (! ($draft['timer_running'] ?? false)) {
                            $draft['timer_running'] = true;
                            $draft['timer_updated_at'] = now()->toIso8601String();
                        }
                    } elseif ($nextScene === 'ingame') {
                        $ingame = $locked->ingame_state ?? OverlayMatch::defaultInGameState();
                        if (! ($ingame['clock_running'] ?? false)) {
                            $ingame['clock_running'] = true;
                            $ingame['clock_updated_at'] = now()->toIso8601String();
                            $locked->ingame_state = $ingame;
                        }
                    }
                    break;
            }

            $locked->draft_state = $draft;
            if ($lastAction !== null) {
                $locked->last_action = $lastAction;
            } elseif (in_array($action, ['undo', 'reset', 'clear_slot'], true)) {
                $locked->last_action = null;
            }
            $locked->state_version = $locked->state_version + 1;
            $locked->save();

            return $locked;
        });

        return response()->json([
            'state_version' => $updatedMatch->state_version,
            'match' => $updatedMatch->toOverlayPayload(),
        ]);
    }

    private function resolveSlotArrayKey(string $team, string $slotType): string
    {
        return ($team === 'blue' ? 'blue' : 'red').'_'.($slotType === 'ban' ? 'bans' : 'picks');
    }

    /**
     * @param  array<string, mixed>  $draft
     */
    private function isHeroUsedElsewhere(array $draft, int $heroId, string $targetKey, int $targetIndex): bool
    {
        foreach (['blue_bans', 'red_bans', 'blue_picks', 'red_picks'] as $key) {
            $slots = $draft[$key] ?? [];
            foreach ($slots as $idx => $assignedId) {
                if ($key === $targetKey && (int) $idx === $targetIndex) {
                    continue;
                }
                if ((int) $assignedId === $heroId) {
                    return true;
                }
            }
        }

        return false;
    }

    /**
     * @param  array<string, mixed>  $draft
     * @return list<array<string, mixed>>
     */
    private function pushSnapshot(array $draft): array
    {
        $history = $draft['history'] ?? [];
        $history[] = [
            'blue_bans' => $draft['blue_bans'] ?? [null, null, null, null, null],
            'red_bans' => $draft['red_bans'] ?? [null, null, null, null, null],
            'blue_picks' => $draft['blue_picks'] ?? [null, null, null, null, null],
            'red_picks' => $draft['red_picks'] ?? [null, null, null, null, null],
            'active_step' => $draft['active_step'] ?? 0,
        ];

        if (count($history) > 30) {
            array_shift($history);
        }

        return $history;
    }

    /**
     * @param  array<string, mixed>  $draft
     */
    private function computeCurrentTimerSeconds(array $draft): int
    {
        $base = (int) ($draft['timer_seconds'] ?? 30);
        if (! ($draft['timer_running'] ?? false) || empty($draft['timer_updated_at'])) {
            return max(0, $base);
        }

        $elapsed = (int) max(0, now()->diffInSeconds($draft['timer_updated_at'], true));

        return max(0, $base - $elapsed);
    }
}
