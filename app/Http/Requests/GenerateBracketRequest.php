<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

class GenerateBracketRequest extends FormRequest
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
            'team_ids' => ['required', 'array', 'min:2', 'max:64'],
            'team_ids.*' => ['integer', 'distinct'],
            'seeding' => ['required', 'in:order,random'],
            'round_formats' => ['required', 'array', 'min:1', 'max:6'],
            'round_formats.*' => ['in:BO1,BO3,BO5,BO7'],
        ];
    }
}
