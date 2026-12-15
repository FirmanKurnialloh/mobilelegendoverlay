<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StoreMlbbMatchResultRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        return [
            'game_number' => ['required', 'integer', 'min:1', 'max:7'],
            'match_id' => ['required_without:post_match_data', 'nullable', 'string', 'max:500'],
            'post_match_data' => ['required_without:match_id', 'nullable', 'array'],
            'post_match_data.battle_id' => ['nullable', 'string', 'max:64'],
            'post_match_data.game_time' => ['required_with:post_match_data', 'integer', 'min:0', 'max:7200'],
            'post_match_data.winner_side' => ['nullable', 'string', Rule::in(['blue', 'red'])],
            'post_match_data.blue_kills' => ['required_with:post_match_data', 'integer', 'min:0', 'max:200'],
            'post_match_data.red_kills' => ['required_with:post_match_data', 'integer', 'min:0', 'max:200'],
            'post_match_data.blue_players' => ['required_with:post_match_data', 'array', 'min:1', 'max:5'],
            'post_match_data.red_players' => ['required_with:post_match_data', 'array', 'min:1', 'max:5'],
            'post_match_data.blue_players.*.name' => ['required', 'string', 'max:80'],
            'post_match_data.blue_players.*.local_hero_id' => ['nullable', 'integer', 'exists:heroes,id'],
            'post_match_data.blue_players.*.kill_num' => ['required', 'integer', 'min:0', 'max:100'],
            'post_match_data.blue_players.*.dead_num' => ['required', 'integer', 'min:0', 'max:100'],
            'post_match_data.blue_players.*.assist_num' => ['required', 'integer', 'min:0', 'max:100'],
            'post_match_data.blue_players.*.gold_total' => ['required', 'integer', 'min:0', 'max:200000'],
            'post_match_data.blue_players.*.max_level' => ['required', 'integer', 'min:1', 'max:15'],
            'post_match_data.blue_players.*.score' => ['nullable', 'numeric', 'min:0', 'max:30'],
            'post_match_data.blue_players.*.is_mvp' => ['nullable', 'boolean'],
            'post_match_data.blue_players.*.hero_hurt_rate' => ['nullable', 'integer', 'min:0', 'max:100'],
            'post_match_data.blue_players.*.fight_rate' => ['nullable', 'integer', 'min:0', 'max:100'],
            'post_match_data.red_players.*.name' => ['required', 'string', 'max:80'],
            'post_match_data.red_players.*.local_hero_id' => ['nullable', 'integer', 'exists:heroes,id'],
            'post_match_data.red_players.*.kill_num' => ['required', 'integer', 'min:0', 'max:100'],
            'post_match_data.red_players.*.dead_num' => ['required', 'integer', 'min:0', 'max:100'],
            'post_match_data.red_players.*.assist_num' => ['required', 'integer', 'min:0', 'max:100'],
            'post_match_data.red_players.*.gold_total' => ['required', 'integer', 'min:0', 'max:200000'],
            'post_match_data.red_players.*.max_level' => ['required', 'integer', 'min:1', 'max:15'],
            'post_match_data.red_players.*.score' => ['nullable', 'numeric', 'min:0', 'max:30'],
            'post_match_data.red_players.*.is_mvp' => ['nullable', 'boolean'],
            'post_match_data.red_players.*.hero_hurt_rate' => ['nullable', 'integer', 'min:0', 'max:100'],
            'post_match_data.red_players.*.fight_rate' => ['nullable', 'integer', 'min:0', 'max:100'],
        ];
    }
}
