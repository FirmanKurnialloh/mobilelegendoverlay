<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

class UpdateStudioMatchScoreRequest extends FormRequest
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
            'blue_series_score' => ['required', 'integer', 'min:0', 'max:4'],
            'red_series_score' => ['required', 'integer', 'min:0', 'max:4'],
        ];
    }
}
