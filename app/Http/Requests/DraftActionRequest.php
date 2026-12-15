<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class DraftActionRequest extends FormRequest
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
            'action' => [
                'required',
                'string',
                Rule::in([
                    'prev',
                    'next',
                    'set_step',
                    'undo',
                    'swap',
                    'clear_slot',
                    'reset',
                    'toggle_auto_advance',
                    'timer_start',
                    'timer_pause',
                    'timer_reset',
                    'complete_draft',
                    'reopen_draft',
                    'set_stage_mode',
                    'set_draft_layout',
                    'set_bgm_volume',
                    'set_standby_view',
                    'set_scene',
                ]),
            ],
            'step' => ['required_if:action,set_step', 'integer', 'min:0', 'max:19'],
            'team' => ['required_if:action,swap,clear_slot', 'string', Rule::in(['blue', 'red'])],
            'slot_type' => ['required_if:action,clear_slot', 'string', Rule::in(['ban', 'pick'])],
            'slot_index' => ['required_if:action,clear_slot', 'integer', 'min:0', 'max:4'],
            'from_index' => ['required_if:action,swap', 'integer', 'min:0', 'max:4'],
            'to_index' => ['required_if:action,swap', 'integer', 'min:0', 'max:4'],
            'auto_advance' => ['required_if:action,toggle_auto_advance', 'boolean'],
            'stage_mode' => ['required_if:action,set_stage_mode', 'string', Rule::in(['spotlight', 'camera'])],
            'draft_layout' => ['required_if:action,set_draft_layout', 'string', Rule::in(['classic', 'bottom_dock'])],
            'bgm_volume' => ['required_if:action,set_bgm_volume', 'numeric', 'min:0', 'max:1'],
            'standby_view' => ['required_if:action,set_standby_view', 'string', Rule::in(['loop', 'bracket', 'match'])],
            'standby_loop_seconds' => ['sometimes', 'integer', 'min:3', 'max:120'],
            'scene' => ['required_if:action,set_scene', 'string', Rule::in(['standby', 'bracket', 'draft', 'analysis', 'ingame', 'victory'])],
        ];
    }
}
