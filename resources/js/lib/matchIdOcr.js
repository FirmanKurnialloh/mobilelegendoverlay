const HEX_ID_LENGTH = 24;

const OCR_CONFUSIONS = { O: '0', o: '0', I: '1', l: '1', '|': '1', S: '5', B: '8' };

const UI_NOISE_WORDS = new Set([
    'victory',
    'defeat',
    'menang',
    'kalah',
    'duration',
    'durasi',
    'pertandingan',
    'data',
    'damage',
    'equipment',
    'stats',
    'details',
    'overview',
    'continue',
    'lanjutkan',
    'keluar',
    'share',
    'bagikan',
    'save',
    'simpan',
    'replay',
    'battle',
    'battleid',
    'gold',
    'kda',
    'vs',
    'report',
    'follow',
    'like',
    'semua',
    'quick',
    'chat',
    'rank',
    'classic',
    'custom',
]);

function toHexCandidate(token) {
    const fixed = [...token].map((char) => OCR_CONFUSIONS[char] ?? char).join('');
    return /^[0-9a-fA-F]+$/.test(fixed) ? fixed.toLowerCase() : null;
}

export function extractMatchIdFromText(text) {
    const source = String(text || '');

    const fromUrl = source.match(/matchId=([a-zA-Z0-9_-]{6,64})/i);
    if (fromUrl) {
        return fromUrl[1];
    }

    const tokens = source.replace(/[^a-zA-Z0-9|]+/g, ' ').split(' ');
    for (const token of tokens) {
        if (token.length === HEX_ID_LENGTH) {
            const hex = toHexCandidate(token);
            if (hex && /[a-f]/.test(hex) && /\d/.test(hex)) {
                return hex;
            }
        }
    }

    // OCR sometimes splits the ID with spaces, e.g. "6b1c08e8 292f5c44 30fe5749".
    for (const fixConfusions of [false, true]) {
        for (let start = 0; start < tokens.length; start++) {
            let joined = '';
            for (let end = start; end < tokens.length && joined.length < HEX_ID_LENGTH; end++) {
                joined += tokens[end];
            }
            const hex = fixConfusions
                ? toHexCandidate(joined)
                : /^[0-9a-f]+$/i.test(joined)
                  ? joined.toLowerCase()
                  : null;
            if (joined.length === HEX_ID_LENGTH && hex && /[a-f]/.test(hex) && /\d/.test(hex)) {
                return hex;
            }
        }
    }

    return null;
}

export function extractBattleIdFromText(text) {
    const source = String(text || '');
    const labeled = source.match(/battle\s*id\D{0,5}(\d[\d\s]{14,22}\d)/i);
    if (labeled) {
        return labeled[1].replace(/\s+/g, '');
    }

    const standalone = source.match(/\b(\d{17,20})\b/);
    return standalone ? standalone[1] : null;
}

export function extractWordsFromPage(page) {
    const words = [];
    for (const block of page?.blocks || []) {
        for (const paragraph of block?.paragraphs || []) {
            for (const line of paragraph?.lines || []) {
                for (const word of line?.words || []) {
                    const text = String(word?.text || '').trim();
                    if (text && word?.bbox) {
                        words.push({
                            text,
                            confidence: Number(word.confidence ?? 0),
                            bbox: word.bbox,
                        });
                    }
                }
            }
        }
    }
    return words;
}

function normalizeNameForMatch(value) {
    return String(value || '')
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '');
}

function nameSimilarity(a, b) {
    const na = normalizeNameForMatch(a);
    const nb = normalizeNameForMatch(b);
    if (!na || !nb) {
        return 0;
    }
    if (na === nb) {
        return 1;
    }
    if (na.includes(nb) || nb.includes(na)) {
        return Math.min(na.length, nb.length) / Math.max(na.length, nb.length);
    }

    const bigrams = (str) => {
        const set = [];
        for (let i = 0; i < str.length - 1; i++) {
            set.push(str.slice(i, i + 2));
        }
        return set;
    };
    const ba = bigrams(na);
    const bb = bigrams(nb);
    if (ba.length === 0 || bb.length === 0) {
        return 0;
    }
    const counts = new Map();
    for (const gram of ba) {
        counts.set(gram, (counts.get(gram) || 0) + 1);
    }
    let overlap = 0;
    for (const gram of bb) {
        const count = counts.get(gram) || 0;
        if (count > 0) {
            overlap++;
            counts.set(gram, count - 1);
        }
    }
    return (2 * overlap) / (ba.length + bb.length);
}

export function parseDurationSeconds(text) {
    const source = String(text || '');
    const cleaned = source
        .replace(/\b\d{1,4}[-/]\d{1,2}[-/]\d{2,4}\b/g, ' ')
        .replace(/\b\d{1,2}:\d{2}:\d{2}\b/g, ' ');

    const labeled = cleaned.match(/(?:duration|durasi|pertandingan|time|waktu)\D{0,16}(\d{1,2})\s*[:;.]\s*([0-5]\d)/i);
    if (labeled) {
        return Number(labeled[1]) * 60 + Number(labeled[2]);
    }

    const matches = [...cleaned.matchAll(/\b(\d{1,2})\s*:\s*([0-5]\d)\b/g)];
    for (const m of matches) {
        const mins = Number(m[1]);
        const secs = Number(m[2]);
        if (mins >= 1 && mins <= 99) {
            return mins * 60 + secs;
        }
    }

    return 0;
}

export function parseHeaderStats(headerText, headerWords = [], cropWidth = 1000) {
    const source = String(headerText || '');
    const gameTime = parseDurationSeconds(source);

    // Winner side detection via word horizontal position.
    let winnerSide = null;
    for (const word of headerWords) {
        const lower = word.text.toLowerCase().replace(/[^a-z]/g, '');
        const centerX = ((word.bbox.x0 + word.bbox.x1) / 2) / Math.max(1, cropWidth);
        if (lower.includes('victor') || lower === 'menang') {
            winnerSide = centerX > 0.58 ? 'red' : 'blue';
            break;
        }
        if (lower.includes('defeat') || lower === 'kalah') {
            winnerSide = centerX > 0.58 ? 'blue' : 'red';
            break;
        }
    }
    if (!winnerSide) {
        if (/\b(?:victory|menang)\b/i.test(source)) {
            winnerSide = 'blue';
        } else if (/\b(?:defeat|kalah)\b/i.test(source)) {
            winnerSide = 'red';
        }
    }

    // Total team kills from header: e.g. "27 VICTORY 13" or "27 VS 13" or largest left/right integers.
    let blueKills = null;
    let redKills = null;
    const bannerMatch = source.match(/\b(\d{1,2})\s+(?:victory|defeat|menang|kalah|vs|-|—)\s+(\d{1,2})\b/i);
    if (bannerMatch) {
        blueKills = Number(bannerMatch[1]);
        redKills = Number(bannerMatch[2]);
    } else if (headerWords.length > 0) {
        const leftCandidates = [];
        const rightCandidates = [];

        for (const word of headerWords) {
            const clean = word.text.replace(/[^0-9]/g, '');
            if (!/^\d{1,2}$/.test(clean) || word.text.includes(':') || word.text.includes('.')) {
                continue;
            }
            const value = Number(clean);
            if (value < 0 || value > 99) {
                continue;
            }
            const centerX = ((word.bbox.x0 + word.bbox.x1) / 2) / Math.max(1, cropWidth);
            const height = word.bbox.y1 - word.bbox.y0;
            if (centerX >= 0.05 && centerX <= 0.45) {
                leftCandidates.push({ value, height, centerX });
            } else if (centerX >= 0.55 && centerX <= 0.95) {
                rightCandidates.push({ value, height, centerX });
            }
        }

        leftCandidates.sort((a, b) => b.height - a.height);
        rightCandidates.sort((a, b) => b.height - a.height);

        if (leftCandidates[0] && rightCandidates[0]) {
            blueKills = leftCandidates[0].value;
            redKills = rightCandidates[0].value;
        }
    }

    return { gameTime, winnerSide, blueKills, redKills };
}

export function parseScoreToken(text) {
    const raw = String(text || '').trim();
    if (!raw) {
        return null;
    }

    // Standard decimal like "11.5", "9.2", "7.27" (trailing medal glare digit trimmed to 1 decimal).
    const decMatch = raw.match(/(\d{1,2})\s*[.,]\s*(\d)/);
    if (decMatch) {
        const val = Number(`${decMatch[1]}.${decMatch[2]}`);
        if (val >= 2.0 && val <= 20.0) {
            return val;
        }
    }

    // Space-separated decimal like "9 2" -> 9.2.
    const spacedMatch = raw.match(/\b(\d{1,2})\s+(\d)\b/);
    if (spacedMatch) {
        const val = Number(`${spacedMatch[1]}.${spacedMatch[2]}`);
        if (val >= 2.0 && val <= 20.0) {
            return val;
        }
    }

    // Missing decimal point like "115" -> 11.5 or "47" -> 4.7.
    const digits = raw.replace(/[^0-9]/g, '');
    if (digits.length === 3) {
        const val = Number(`${digits.slice(0, 2)}.${digits[2]}`);
        if (val >= 10.0 && val <= 20.0) {
            return val;
        }
    }
    if (digits.length === 2) {
        const val = Number(`${digits[0]}.${digits[1]}`);
        if (val >= 2.0 && val <= 9.9) {
            return val;
        }
    }

    return null;
}

export function parseLevelToken(text) {
    const raw = String(text || '').replace(/[^0-9]/g, '');
    if (!raw) {
        return null;
    }
    if (raw.length === 1 || raw.length === 2) {
        const val = Number(raw);
        if (val >= 1 && val <= 15) {
            return val;
        }
    }
    // e.g. "157" when portrait edge adds a trailing digit to "15".
    if (raw.length >= 2) {
        const prefix2 = Number(raw.slice(0, 2));
        if (prefix2 >= 10 && prefix2 <= 15) {
            return prefix2;
        }
    }
    return null;
}

export function parseKdaGoldRowText(text, side) {
    const source = String(text || '').trim();
    if (!source) {
        return { killNum: null, deadNum: null, assistNum: null, goldTotal: null };
    }

    let killNum = null;
    let deadNum = null;
    let assistNum = null;
    let goldTotal = null;

    const tokens = source.split(/\s+/).filter(Boolean);
    const remaining = [];

    for (const token of tokens) {
        // Explicit slash K/D/A: "8/1/14"
        const slash = token.match(/^(\d{1,2})[/\\|](\d{1,2})[/\\|](\d{1,2})$/);
        if (slash && killNum === null) {
            killNum = Number(slash[1]);
            deadNum = Number(slash[2]);
            assistNum = Number(slash[3]);
            continue;
        }

        // Gold with 'k' suffix: "13.7k"
        const kGold = token.match(/^(\d{1,2}[.,]\d)[kK]$/);
        if (kGold && goldTotal === null) {
            goldTotal = Math.round(Number(kGold[1].replace(',', '.')) * 1000);
            continue;
        }

        // Gold with thousands separator: "13,780" or "13.780"
        const sepGold = token.match(/^(\d{1,2})[.,](\d{3})$/);
        if (sepGold && goldTotal === null) {
            goldTotal = Number(`${sepGold[1]}${sepGold[2]}`);
            continue;
        }

        const digits = token.replace(/[^0-9]/g, '');
        if (!digits) {
            continue;
        }

        const num = Number(digits);
        if (digits.length >= 4 && digits.length <= 5 && num >= 500 && num <= 80000 && goldTotal === null) {
            goldTotal = num;
            continue;
        }

        if (num >= 0 && num <= 60) {
            remaining.push(num);
        }
    }

    if (killNum === null && remaining.length >= 3) {
        // On Blue side, K D A are the leftmost 3 small numbers (or last 3 if noise preceded);
        // on Red side, Gold is leftmost and K D A follow on the right.
        const triplet = side === 'blue' ? remaining.slice(-3) : remaining.slice(0, 3);
        killNum = triplet[0];
        deadNum = triplet[1];
        assistNum = triplet[2];
    }

    return { killNum, deadNum, assistNum, goldTotal };
}

function cleanOcrIgn(raw) {
    let cleaned = String(raw || '')
        .replace(/^[\s@&©®™•·*°<>|]+/, '')
        .replace(/[\s@&©®™•·*°]+$/, '')
        .replace(/\s+/g, ' ')
        .trim();

    // Strip bracketed clan/guild tags like "[EVOS] Branz" or "Branz [EVOS]" when an IGN remains.
    const leadingBracket = cleaned.match(/^\[[^\]]{1,8}\]\s+(.+)$/);
    if (leadingBracket && leadingBracket[1].trim().length >= 2) {
        cleaned = leadingBracket[1].trim();
    }
    const trailingBracket = cleaned.match(/^(.+?)\s+\[[^\]]{1,8}\]$/);
    if (trailingBracket && trailingBracket[1].trim().length >= 2) {
        cleaned = trailingBracket[1].trim();
    }

    return cleaned;
}

/**
 * Sample the brightest text pixels inside an OCR word's bounding box on the
 * original RGB canvas to distinguish MLBB's warm gold/yellow squad/clan tags
 * from cool white/lavender player IGNs.
 */
function sampleWordColorMetrics(colorCtx, canvasW, canvasH, bbox) {
    const x0 = Math.max(0, Math.min(canvasW - 1, Math.floor(bbox.x0)));
    const y0 = Math.max(0, Math.min(canvasH - 1, Math.floor(bbox.y0)));
    const x1 = Math.max(x0 + 1, Math.min(canvasW, Math.ceil(bbox.x1)));
    const y1 = Math.max(y0 + 1, Math.min(canvasH, Math.ceil(bbox.y1)));
    const rw = x1 - x0;
    const rh = y1 - y0;

    const data = colorCtx.getImageData(x0, y0, rw, rh).data;
    const pixels = [];
    for (let i = 0; i < data.length; i += 4) {
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        pixels.push({ r, g, b, lum });
    }

    if (pixels.length === 0) {
        return null;
    }

    // Focus on the brightest 35% of non-cyan glyph pixels (excluding bright cyan ♂ icons
    // that occasionally merge into the edge of a trailing Red squad tag like "8.1@").
    const nonCyan = pixels.filter((p) => p.b - p.r < 90);
    const pool = nonCyan.length >= 8 ? nonCyan : pixels;
    pool.sort((a, b) => b.lum - a.lum);
    const take = Math.max(4, Math.floor(pool.length * 0.35));
    let sumRB = 0;
    let sumGB = 0;
    let maxRB = -999;

    for (let i = 0; i < take; i++) {
        const p = pool[i];
        const rb = p.r - p.b;
        const gb = p.g - p.b;
        sumRB += rb;
        sumGB += gb;
        if (rb > maxRB) {
            maxRB = rb;
        }
    }

    return {
        avgRB: sumRB / take,
        avgGB: sumGB / take,
        maxRB,
    };
}

/**
 * Remove MLBB squad/clan tags (gold/yellow text on the leading edge of Blue IGNs
 * or trailing edge of Red IGNs) and stray gender icons while keeping multi-word IGNs intact.
 */
export function stripClanTagWordsFromRow(rowWords, colorCtx, canvasW, canvasH, side) {
    const sorted = [...(rowWords || [])].sort((a, b) => a.bbox.x0 - b.bbox.x0);
    if (sorted.length <= 1 || !colorCtx) {
        return sorted.map((w) => w.text).join(' ').trim();
    }

    const withMetrics = sorted.map((word) => ({
        word,
        metrics: sampleWordColorMetrics(colorCtx, canvasW, canvasH, word.bbox),
    }));

    const isWarmClanWord = (candidateMetrics, referenceList) => {
        if (!candidateMetrics) {
            return false;
        }
        const validRefs = referenceList.filter((item) => item.metrics !== null);
        const refAvgRB =
            validRefs.length > 0
                ? validRefs.reduce((sum, item) => sum + item.metrics.avgRB, 0) / validRefs.length
                : -50;
        const refAvgGB =
            validRefs.length > 0
                ? validRefs.reduce((sum, item) => sum + item.metrics.avgGB, 0) / validRefs.length
                : -35;

        const stronglyGoldAbsolute = candidateMetrics.maxRB >= 10 && candidateMetrics.avgGB >= -12;
        const warmerThanIgn =
            candidateMetrics.avgRB - refAvgRB >= 22 && candidateMetrics.avgGB - refAvgGB >= 18;

        return stronglyGoldAbsolute || warmerThanIgn;
    };

    const remaining = [...withMetrics];

    if (side === 'blue') {
        // On Blue side, gender icon / badge / gold clan tag appear at the START (left).
        while (remaining.length > 1) {
            const head = remaining[0];
            const cleanToken = head.word.text.replace(/[^a-zA-Z0-9]/g, '');
            const isTinySymbol = cleanToken.length === 0;
            const isTagLength = cleanToken.length <= 8;
            if (isTinySymbol || (isTagLength && isWarmClanWord(head.metrics, remaining.slice(1)))) {
                remaining.shift();
                continue;
            }
            break;
        }
    } else {
        // On Red side, gold clan tag / gender icon appear at the END (right).
        while (remaining.length > 1) {
            const tail = remaining[remaining.length - 1];
            const cleanToken = tail.word.text.replace(/[^a-zA-Z0-9]/g, '');
            const isTinySymbol = cleanToken.length === 0;
            const isTagLength = cleanToken.length <= 8;
            const isCyanGenderIcon =
                cleanToken.length <= 2 && tail.metrics !== null && tail.metrics.avgRB <= -110;
            if (
                isTinySymbol ||
                isCyanGenderIcon ||
                (isTagLength && isWarmClanWord(tail.metrics, remaining.slice(0, -1)))
            ) {
                remaining.pop();
                continue;
            }
            break;
        }
    }

    return remaining.map((item) => item.word.text).join(' ').trim();
}

function groupStackedWordsByRow(words, padY, rowPitch) {
    const rows = [[], [], [], [], []];
    for (const word of words || []) {
        const cy = (word.bbox.y0 + word.bbox.y1) / 2;
        const idx = Math.floor((cy - padY * 0.5) / Math.max(1, rowPitch));
        const clamped = Math.max(0, Math.min(4, idx));
        rows[clamped].push(word);
    }
    return rows.map((rowWords) =>
        [...rowWords]
            .sort((a, b) => a.bbox.x0 - b.bbox.x0)
            .map((w) => w.text)
            .join(' ')
            .trim(),
    );
}

function groupStackedWordObjectsByRow(words, padY, rowPitch) {
    const rows = [[], [], [], [], []];
    for (const word of words || []) {
        const cy = (word.bbox.y0 + word.bbox.y1) / 2;
        const idx = Math.floor((cy - padY * 0.5) / Math.max(1, rowPitch));
        const clamped = Math.max(0, Math.min(4, idx));
        rows[clamped].push(word);
    }
    return rows;
}

function parseRowTokensFallback(rowWords, cropWidth, side) {
    const sorted = [...rowWords].sort((a, b) => a.bbox.x0 - b.bbox.x0);
    const joined = sorted.map((w) => w.text).join(' ');

    let killNum = null;
    let deadNum = null;
    let assistNum = null;
    let goldTotal = null;
    let maxLevel = null;
    let score = null;
    let isMvp = false;
    let heroHurtRate = null;

    const usedIndices = new Set();

    sorted.forEach((word, idx) => {
        const clean = word.text.replace(/[^a-zA-Z]/g, '').toUpperCase();
        if (clean === 'MVP' || clean === 'MVF' || clean === 'MVR') {
            isMvp = true;
            usedIndices.add(idx);
        }
    });

    const kdaSlashMatch = joined.match(/\b(\d{1,2})\s*[/\\|]\s*(\d{1,2})\s*[/\\|]\s*(\d{1,2})\b/);
    if (kdaSlashMatch) {
        const k = Number(kdaSlashMatch[1]);
        const d = Number(kdaSlashMatch[2]);
        const a = Number(kdaSlashMatch[3]);
        if (k <= 50 && d <= 50 && a <= 60) {
            killNum = k;
            deadNum = d;
            assistNum = a;
            sorted.forEach((word, idx) => {
                if (/^\d{1,2}[/\\|]\d{1,2}(?:[/\\|]\d{1,2})?$/.test(word.text) || /^[/\\|]$/.test(word.text)) {
                    usedIndices.add(idx);
                }
            });
        }
    }

    sorted.forEach((word, idx) => {
        if (usedIndices.has(idx) || goldTotal !== null) {
            return;
        }
        const kMatch = word.text.match(/^(\d{1,2}[.,]\d)[kK]$/);
        if (kMatch) {
            goldTotal = Math.round(Number(kMatch[1].replace(',', '.')) * 1000);
            usedIndices.add(idx);
            return;
        }
        const groupedMatch = word.text.match(/^(\d{1,2})[.,](\d{3})$/);
        if (groupedMatch) {
            const val = Number(`${groupedMatch[1]}${groupedMatch[2]}`);
            if (val >= 500 && val <= 80000) {
                goldTotal = val;
                usedIndices.add(idx);
                return;
            }
        }
        const rawDigits = word.text.replace(/[^0-9]/g, '');
        if (/^\d{4,5}$/.test(rawDigits) && !word.text.includes('%')) {
            const val = Number(rawDigits);
            if (val >= 500 && val <= 80000) {
                goldTotal = val;
                usedIndices.add(idx);
            }
        }
    });

    sorted.forEach((word, idx) => {
        if (usedIndices.has(idx) || score !== null) {
            return;
        }
        const scoreMatch = word.text.match(/^(\d{1,2})[.,](\d)$/);
        if (scoreMatch) {
            const val = Number(`${scoreMatch[1]}.${scoreMatch[2]}`);
            if (val >= 3.0 && val <= 20.0) {
                score = val;
                usedIndices.add(idx);
            }
        }
    });

    sorted.forEach((word, idx) => {
        if (usedIndices.has(idx) || heroHurtRate !== null) {
            return;
        }
        const pctMatch = word.text.match(/^(\d{1,3})%$/);
        if (pctMatch) {
            const val = Number(pctMatch[1]);
            if (val >= 0 && val <= 100) {
                heroHurtRate = val;
                usedIndices.add(idx);
            }
        }
    });

    sorted.forEach((word, idx) => {
        if (usedIndices.has(idx) || maxLevel !== null) {
            return;
        }
        const lvMatch = word.text.match(/^lv\.?\s*(\d{1,2})$/i);
        if (lvMatch) {
            const val = Number(lvMatch[1]);
            if (val >= 1 && val <= 15) {
                maxLevel = val;
                usedIndices.add(idx);
                return;
            }
        }
        if (/^\d{1,2}$/.test(word.text)) {
            const val = Number(word.text);
            const centerX = ((word.bbox.x0 + word.bbox.x1) / 2) / Math.max(1, cropWidth);
            const nearPortrait = side === 'blue' ? centerX <= 0.22 : centerX >= 0.78;
            if (nearPortrait && val >= 1 && val <= 15) {
                maxLevel = val;
                usedIndices.add(idx);
            }
        }
    });

    if (killNum === null) {
        const smallNums = [];
        sorted.forEach((word, idx) => {
            if (usedIndices.has(idx)) {
                return;
            }
            if (/^\d{1,2}$/.test(word.text)) {
                const val = Number(word.text);
                if (val >= 0 && val <= 50) {
                    smallNums.push({ idx, val, x0: word.bbox.x0 });
                }
            }
        });
        if (smallNums.length >= 3) {
            let bestTriplet = smallNums.slice(0, 3);
            let bestSpan = bestTriplet[2].x0 - bestTriplet[0].x0;
            for (let i = 1; i <= smallNums.length - 3; i++) {
                const span = smallNums[i + 2].x0 - smallNums[i].x0;
                if (span < bestSpan) {
                    bestSpan = span;
                    bestTriplet = smallNums.slice(i, i + 3);
                }
            }
            killNum = bestTriplet[0].val;
            deadNum = bestTriplet[1].val;
            assistNum = bestTriplet[2].val;
            bestTriplet.forEach((item) => usedIndices.add(item.idx));
        }
    }

    const nameTokens = [];
    sorted.forEach((word, idx) => {
        if (usedIndices.has(idx)) {
            return;
        }
        const cleaned = word.text.replace(/^[^a-zA-Z0-9_.-]+|[^a-zA-Z0-9_.-]+$/g, '');
        if (cleaned.length < 2) {
            return;
        }
        if (/^\d+$/.test(cleaned) || UI_NOISE_WORDS.has(cleaned.toLowerCase())) {
            return;
        }
        nameTokens.push(cleaned);
    });

    const ocrName = nameTokens.join(' ').trim();
    const hasStat =
        killNum !== null ||
        goldTotal !== null ||
        score !== null ||
        isMvp ||
        heroHurtRate !== null ||
        ocrName.length >= 2;

    return {
        hasStat,
        ocrName,
        killNum,
        deadNum,
        assistNum,
        goldTotal,
        maxLevel,
        score,
        isMvp,
        heroHurtRate,
    };
}

function attachRosterAndPicks(parsedRows, rosterHints = {}) {
    const rosterPlayers = Array.isArray(rosterHints.players) ? rosterHints.players : [];
    const rosterPicks = Array.isArray(rosterHints.picks) ? rosterHints.picks : [];
    const usedRosterSlots = new Set();

    return parsedRows.map((row, idx) => {
        let matchedSlot = null;
        if (row.ocrName) {
            let bestScore = 0;
            rosterPlayers.forEach((rosterName, rIdx) => {
                if (usedRosterSlots.has(rIdx) || !rosterName || /^\[Player/i.test(rosterName)) {
                    return;
                }
                const sim = nameSimilarity(row.ocrName, rosterName);
                if (sim >= 0.48 && sim > bestScore) {
                    bestScore = sim;
                    matchedSlot = rIdx;
                }
            });
        }
        if (matchedSlot !== null) {
            usedRosterSlots.add(matchedSlot);
        }

        const fallbackSlot = matchedSlot ?? idx;
        const rosterName = rosterPlayers[fallbackSlot];
        const cleanRosterName = rosterName && !/^\[Player/i.test(rosterName) ? rosterName : '';
        const finalName =
            matchedSlot !== null
                ? cleanRosterName
                : row.ocrName || cleanRosterName || `Player ${idx + 1}`;
        const localHeroId = rosterPicks[fallbackSlot] ? Number(rosterPicks[fallbackSlot]) : null;

        return {
            name: finalName,
            local_hero_id: localHeroId,
            kill_num: row.killNum ?? 0,
            dead_num: row.deadNum ?? 0,
            assist_num: row.assistNum ?? 0,
            gold_total: row.goldTotal ?? 0,
            max_level: row.maxLevel ?? 15,
            score: row.score ?? 0,
            is_mvp: Boolean(row.isMvp),
            hero_hurt_rate: row.heroHurtRate ?? 0,
            fight_rate: 0,
            _hasKda: row.killNum !== null,
        };
    });
}

export function parseTeamPanelWords(words, cropWidth, cropHeight, side, rosterHints = {}) {
    const usefulWords = (words || []).filter((w) => {
        const lower = w.text.toLowerCase().replace(/[^a-z0-9]/g, '');
        return Boolean(lower) && !UI_NOISE_WORDS.has(lower);
    });

    const bands = [[], [], [], [], []];
    if (usefulWords.length > 0) {
        const yCenters = usefulWords.map((w) => (w.bbox.y0 + w.bbox.y1) / 2);
        const minY = Math.min(...yCenters);
        const maxY = Math.max(...yCenters);
        const span = maxY - minY;

        const useContentSpan = span >= cropHeight * 0.45;
        const startY = useContentSpan ? Math.max(0, minY - span * 0.08) : 0;
        const totalH = useContentSpan ? Math.max(1, span * 1.16) : Math.max(1, cropHeight);

        for (const word of usefulWords) {
            const cy = (word.bbox.y0 + word.bbox.y1) / 2;
            const bandIdx = Math.max(0, Math.min(4, Math.floor(((cy - startY) / totalH) * 5)));
            bands[bandIdx].push(word);
        }
    }

    const parsedRows = bands.map((bandWords) => parseRowTokensFallback(bandWords, cropWidth, side));
    return attachRosterAndPicks(parsedRows, rosterHints);
}

function loadImageFromFile(file) {
    return new Promise((resolve, reject) => {
        const url = URL.createObjectURL(file);
        const img = new window.Image();
        img.onload = () => resolve({ img, revoke: () => URL.revokeObjectURL(url) });
        img.onerror = () => {
            URL.revokeObjectURL(url);
            reject(new Error('File gambar tidak dapat dibaca.'));
        };
        img.src = url;
    });
}

/**
 * Normalize grayscale luminance of a rectangular sub-region on a canvas context
 * using percentile contrast stretching and automatic dark-UI inversion.
 */
function normalizeRegionInPlace(ctx, rx, ry, rw, rh, contrast = 2.0) {
    const imageData = ctx.getImageData(rx, ry, rw, rh);
    const data = imageData.data;
    const count = rw * rh;
    if (count === 0) {
        return;
    }

    const lums = new Float32Array(count);
    let sum = 0;
    for (let i = 0, p = 0; i < data.length; i += 4, p++) {
        const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
        lums[p] = lum;
        sum += lum;
    }

    const avg = sum / count;
    const isDarkUi = avg < 150;

    // Sample up to 4096 pixels for fast percentile estimation.
    const stride = Math.max(1, Math.floor(count / 4096));
    const sample = [];
    for (let i = 0; i < count; i += stride) {
        sample.push(lums[i]);
    }
    sample.sort((a, b) => a - b);

    const lowP = sample[Math.floor(sample.length * (isDarkUi ? 0.22 : 0.02))] ?? 0;
    const highP = sample[Math.min(sample.length - 1, Math.floor(sample.length * (isDarkUi ? 0.99 : 0.96)))] ?? 255;
    const range = Math.max(35, highP - lowP);

    for (let i = 0, p = 0; i < data.length; i += 4, p++) {
        let norm = (lums[p] - lowP) / range;
        if (isDarkUi) {
            norm = 1 - norm;
        }
        const stretched = (norm - 0.5) * contrast + 0.5;
        const val = stretched <= 0 ? 0 : stretched >= 1 ? 255 : Math.round(stretched * 255);
        data[i] = val;
        data[i + 1] = val;
        data[i + 2] = val;
        data[i + 3] = 255;
    }

    ctx.putImageData(imageData, rx, ry);
}

/**
 * Detect MLBB's signature Blue/Red column header bar (`y ~ 15%..21% H`) to anchor
 * exact aspect-ratio-independent coordinates across 16:9, 19.5:9, 20:9, and 21:9 screens.
 */
function detectScoreboardGeometry(img) {
    const w = img.naturalWidth;
    const h = img.naturalHeight;
    if (w < 320 || h < 200 || w / h < 1.25) {
        return null;
    }

    const probe = document.createElement('canvas');
    probe.width = w;
    probe.height = h;
    const ctx = probe.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0);

    const scanYStart = Math.round(h * 0.08);
    const scanYEnd = Math.round(h * 0.30);
    const scanH = Math.max(1, scanYEnd - scanYStart);
    const band = ctx.getImageData(0, scanYStart, w, scanH).data;

    const cxApprox = w / 2;
    const leftProbeX = Math.max(0, Math.min(w - 1, Math.round(cxApprox - h * 0.22)));
    const rightProbeX = Math.max(0, Math.min(w - 1, Math.round(cxApprox + h * 0.22)));

    const barYs = [];
    for (let dy = 0; dy < scanH; dy++) {
        const idxL = (dy * w + leftProbeX) * 4;
        const idxR = (dy * w + rightProbeX) * 4;
        const blueScore = band[idxL + 2] - band[idxL];
        const redScore = band[idxR] - band[idxR + 2];
        if (blueScore > 70 && redScore > 55) {
            barYs.push(scanYStart + dy);
        }
    }

    if (barYs.length < Math.max(4, Math.round(h * 0.025))) {
        return null;
    }

    const barTop = barYs[0];
    const barBottom = barYs[barYs.length - 1] + 1;
    const barMidDy = Math.round((barTop + barBottom) / 2) - scanYStart;

    // Locate exact horizontal center where Blue transitions to Red along the bar midline.
    let centerX = cxApprox;
    const xFrom = Math.max(0, Math.round(w * 0.44));
    const xTo = Math.min(w - 1, Math.round(w * 0.56));
    let minAbsDiff = Infinity;
    for (let x = xFrom; x <= xTo; x++) {
        const idx = (barMidDy * w + x) * 4;
        const diff = Math.abs(band[idx + 2] - band[idx]);
        if (diff < minAbsDiff) {
            minAbsDiff = diff;
            centerX = x;
        }
    }

    return {
        w,
        h,
        centerX,
        barTop,
        barBottom,
        rowH: h * 0.1288,
    };
}

function renderSingleBoxCanvas(img, sx, sy, sw, sh, scale = 3.0, contrast = 1.9) {
    const w = img.naturalWidth;
    const h = img.naturalHeight;
    const x = Math.max(0, Math.min(w - 1, Math.round(sx)));
    const y = Math.max(0, Math.min(h - 1, Math.round(sy)));
    const cw = Math.max(1, Math.min(w - x, Math.round(sw)));
    const ch = Math.max(1, Math.min(h - y, Math.round(sh)));

    const dw = Math.min(2200, Math.max(1, Math.round(cw * scale)));
    const effectiveScale = dw / cw;
    const dh = Math.max(1, Math.round(ch * effectiveScale));
    const pad = 24;

    const canvas = document.createElement('canvas');
    canvas.width = dw + pad * 2;
    canvas.height = dh + pad * 2;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, x, y, cw, ch, pad, pad, dw, dh);
    normalizeRegionInPlace(ctx, pad, pad, dw, dh, contrast);

    return { canvas, width: canvas.width, height: canvas.height };
}

/**
 * Stack ONLY the clean text slice of all 5 player rows vertically onto a single
 * white-padded canvas, normalizing each row independently so highlighted rows
 * (player's own cyan highlight) and dark navy rows both produce crisp black text.
 */
function renderStackedRowsCanvas(
    img,
    geom,
    dxStart,
    dxEnd,
    yOffStart,
    yOffEnd,
    scale = 4.0,
    contrast = 2.1,
    keepColor = false,
) {
    const sx = Math.max(0, Math.min(geom.w - 1, Math.round(geom.centerX + dxStart * geom.h)));
    const ex = Math.max(sx + 1, Math.min(geom.w, Math.round(geom.centerX + dxEnd * geom.h)));
    const cw = ex - sx;
    const ch = Math.max(1, Math.round((yOffEnd - yOffStart) * geom.rowH));

    const dw = Math.min(1800, Math.max(1, Math.round(cw * scale)));
    const effectiveScale = dw / cw;
    const dh = Math.max(1, Math.round(ch * effectiveScale));
    const padX = 28;
    const padY = 26;
    const rowPitch = dh + padY;
    const totalH = padY + rowPitch * 5;

    const canvas = document.createElement('canvas');
    canvas.width = dw + padX * 2;
    canvas.height = totalH;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    let colorCtx = null;
    if (keepColor) {
        const colorCanvas = document.createElement('canvas');
        colorCanvas.width = canvas.width;
        colorCanvas.height = canvas.height;
        colorCtx = colorCanvas.getContext('2d', { willReadFrequently: true });
        colorCtx.fillStyle = '#000000';
        colorCtx.fillRect(0, 0, colorCanvas.width, colorCanvas.height);
        colorCtx.imageSmoothingEnabled = true;
        colorCtx.imageSmoothingQuality = 'high';
    }

    for (let r = 0; r < 5; r++) {
        const sy = Math.max(0, Math.min(geom.h - ch, Math.round(geom.barBottom + r * geom.rowH + yOffStart * geom.rowH)));
        const dy = padY + r * rowPitch;
        ctx.drawImage(img, sx, sy, cw, ch, padX, dy, dw, dh);
        if (colorCtx) {
            colorCtx.drawImage(img, sx, sy, cw, ch, padX, dy, dw, dh);
        }
        normalizeRegionInPlace(ctx, padX, dy, dw, dh, contrast);
    }

    return { canvas, colorCtx, padY, rowPitch, width: canvas.width, height: canvas.height };
}

function finalizePostMatchStats({
    battleId,
    gameTime,
    winnerSide,
    headerBlueKills,
    headerRedKills,
    bluePlayers,
    redPlayers,
    rawText,
}) {
    const sumBlueKills = bluePlayers.reduce((sum, p) => sum + Number(p.kill_num || 0), 0);
    const sumRedKills = redPlayers.reduce((sum, p) => sum + Number(p.kill_num || 0), 0);

    const detectedBlueKda = bluePlayers.filter((p) => p._hasKda).length;
    const detectedRedKda = redPlayers.filter((p) => p._hasKda).length;

    // Prefer header kills unless missing or clearly smaller than summed individual kills.
    const blueKills =
        headerBlueKills !== null && (detectedBlueKda < 5 || headerBlueKills >= sumBlueKills)
            ? headerBlueKills
            : sumBlueKills;
    const redKills =
        headerRedKills !== null && (detectedRedKda < 5 || headerRedKills >= sumRedKills)
            ? headerRedKills
            : sumRedKills;

    const resolvedWinner =
        winnerSide ?? (blueKills > redKills ? 'blue' : redKills > blueKills ? 'red' : 'blue');

    const applyTeamDerived = (players, teamKills, isWinningSide) => {
        const hasMvp = players.some((p) => p.is_mvp);
        let bestIdx = -1;
        let bestMetric = -1;

        const updated = players.map((p, idx) => {
            const fightRate =
                teamKills > 0 ? Math.min(100, Math.round(((p.kill_num + p.assist_num) / teamKills) * 100)) : 0;
            const metric = p.score > 0 ? p.score * 10 : (p.kill_num * 2 + p.assist_num) / Math.max(1, p.dead_num);
            if (metric > bestMetric) {
                bestMetric = metric;
                bestIdx = idx;
            }
            return {
                name: p.name,
                local_hero_id: p.local_hero_id,
                kill_num: p.kill_num,
                dead_num: p.dead_num,
                assist_num: p.assist_num,
                gold_total: p.gold_total,
                max_level: p.max_level,
                score: p.score,
                is_mvp: p.is_mvp,
                hero_hurt_rate: p.hero_hurt_rate,
                fight_rate: fightRate,
            };
        });

        if (isWinningSide && !hasMvp && bestIdx >= 0 && bestMetric > 0) {
            updated[bestIdx].is_mvp = true;
        }

        return updated;
    };

    return {
        mode: 'stats',
        matchId: null,
        battleId: battleId || '',
        detectedKdaCount: detectedBlueKda + detectedRedKda,
        rawText,
        postMatchData: {
            battle_id: battleId || '',
            game_time: gameTime || 0,
            winner_side: resolvedWinner,
            blue_kills: blueKills,
            red_kills: redKills,
            blue_players: applyTeamDerived(bluePlayers, blueKills, resolvedWinner === 'blue'),
            red_players: applyTeamDerived(redPlayers, redKills, resolvedWinner === 'red'),
        },
    };
}

async function runPrecisionGridOcr(worker, PSM, img, geom, context, onProgress) {
    const recognizeStrip = async (strip, psm, whitelist = '') => {
        await worker.setParameters({
            tessedit_pageseg_mode: psm,
            tessedit_char_whitelist: whitelist,
            preserve_interword_spaces: '1',
        });
        const res = await worker.recognize(strip.canvas, {}, { text: true, blocks: true });
        return {
            text: res?.data?.text || '',
            words: extractWordsFromPage(res?.data),
        };
    };

    onProgress?.('Membaca header, skor kill & durasi...');
    const bannerCrop = renderSingleBoxCanvas(
        img,
        geom.centerX - geom.h * 0.5,
        geom.h * 0.02,
        geom.h * 1.0,
        Math.max(10, geom.barTop - geom.h * 0.02),
        2.5,
        1.9,
    );
    const bannerOcr = await recognizeStrip(bannerCrop, PSM.SINGLE_LINE);

    const durationCrop = renderSingleBoxCanvas(
        img,
        geom.centerX + geom.h * 0.28,
        Math.max(0, geom.barTop - geom.h * 0.058),
        geom.w - (geom.centerX + geom.h * 0.28),
        geom.h * 0.058,
        4.0,
        2.0,
    );
    const durationOcr = await recognizeStrip(durationCrop, PSM.SINGLE_LINE);

    const footerCrop = renderSingleBoxCanvas(img, 0, geom.h * 0.945, geom.w * 0.42, geom.h * 0.055, 4.0, 2.0);
    const footerOcr = await recognizeStrip(footerCrop, PSM.SINGLE_LINE);

    const quickMatchId = extractMatchIdFromText(`${bannerOcr.text}\n${durationOcr.text}\n${footerOcr.text}`);
    if (quickMatchId) {
        return {
            mode: 'match_id',
            matchId: quickMatchId,
            battleId: extractBattleIdFromText(footerOcr.text),
        };
    }

    onProgress?.('Membaca K/D/A & Gold Tim Blue...');
    const blueKdaStrip = renderStackedRowsCanvas(img, geom, -0.412, -0.19, 0.08, 0.44, 4.0, 2.1);
    const blueKdaOcr = await recognizeStrip(blueKdaStrip, PSM.SINGLE_BLOCK, '0123456789/.,kK ');
    const blueKdaLines = groupStackedWordsByRow(blueKdaOcr.words, blueKdaStrip.padY, blueKdaStrip.rowPitch);

    onProgress?.('Membaca K/D/A & Gold Tim Red...');
    const redKdaStrip = renderStackedRowsCanvas(img, geom, 0.19, 0.412, 0.08, 0.44, 4.0, 2.1);
    const redKdaOcr = await recognizeStrip(redKdaStrip, PSM.SINGLE_BLOCK, '0123456789/.,kK ');
    const redKdaLines = groupStackedWordsByRow(redKdaOcr.words, redKdaStrip.padY, redKdaStrip.rowPitch);

    onProgress?.('Membaca rating, MVP & level...');
    const blueScoreStrip = renderStackedRowsCanvas(img, geom, -0.132, -0.058, 0.72, 0.94, 4.5, 2.1);
    const blueScoreOcr = await recognizeStrip(blueScoreStrip, PSM.SINGLE_BLOCK, '0123456789. ');
    const blueScoreLines = groupStackedWordsByRow(blueScoreOcr.words, blueScoreStrip.padY, blueScoreStrip.rowPitch);

    const redScoreStrip = renderStackedRowsCanvas(img, geom, 0.058, 0.132, 0.72, 0.94, 4.5, 2.1);
    const redScoreOcr = await recognizeStrip(redScoreStrip, PSM.SINGLE_BLOCK, '0123456789. ');
    const redScoreLines = groupStackedWordsByRow(redScoreOcr.words, redScoreStrip.padY, redScoreStrip.rowPitch);

    const blueLevelStrip = renderStackedRowsCanvas(img, geom, -0.822, -0.735, 0.72, 0.96, 4.5, 2.1);
    const blueLevelOcr = await recognizeStrip(blueLevelStrip, PSM.SINGLE_BLOCK, '0123456789 ');
    const blueLevelLines = groupStackedWordsByRow(blueLevelOcr.words, blueLevelStrip.padY, blueLevelStrip.rowPitch);

    const redLevelStrip = renderStackedRowsCanvas(img, geom, 0.735, 0.822, 0.72, 0.96, 4.5, 2.1);
    const redLevelOcr = await recognizeStrip(redLevelStrip, PSM.SINGLE_BLOCK, '0123456789 ');
    const redLevelLines = groupStackedWordsByRow(redLevelOcr.words, redLevelStrip.padY, redLevelStrip.rowPitch);

    onProgress?.('Membaca nama pemain (IGN)...');
    const blueNameStrip = renderStackedRowsCanvas(img, geom, -0.648, -0.415, 0.06, 0.44, 3.5, 2.0, true);
    const blueNameOcr = await recognizeStrip(blueNameStrip, PSM.SINGLE_BLOCK);
    const blueNameLines = groupStackedWordObjectsByRow(
        blueNameOcr.words,
        blueNameStrip.padY,
        blueNameStrip.rowPitch,
    ).map((rowWords) =>
        stripClanTagWordsFromRow(
            rowWords,
            blueNameStrip.colorCtx,
            blueNameStrip.width,
            blueNameStrip.height,
            'blue',
        ),
    );

    const redNameStrip = renderStackedRowsCanvas(img, geom, 0.415, 0.675, 0.06, 0.44, 3.5, 2.0, true);
    const redNameOcr = await recognizeStrip(redNameStrip, PSM.SINGLE_BLOCK);
    const redNameLines = groupStackedWordObjectsByRow(
        redNameOcr.words,
        redNameStrip.padY,
        redNameStrip.rowPitch,
    ).map((rowWords) =>
        stripClanTagWordsFromRow(
            rowWords,
            redNameStrip.colorCtx,
            redNameStrip.width,
            redNameStrip.height,
            'red',
        ),
    );

    const buildRows = (side, kdaLines, scoreLines, levelLines, nameLines) =>
        [0, 1, 2, 3, 4].map((idx) => {
            const kda = parseKdaGoldRowText(kdaLines[idx], side);
            const score = parseScoreToken(scoreLines[idx]);
            const maxLevel = parseLevelToken(levelLines[idx]);
            const ocrName = cleanOcrIgn(nameLines[idx]);
            return {
                ocrName,
                killNum: kda.killNum,
                deadNum: kda.deadNum,
                assistNum: kda.assistNum,
                goldTotal: kda.goldTotal,
                maxLevel,
                score,
                isMvp: false,
                heroHurtRate: 0,
            };
        });

    const bluePlayers = attachRosterAndPicks(
        buildRows('blue', blueKdaLines, blueScoreLines, blueLevelLines, blueNameLines),
        { players: context.bluePlayers || [], picks: context.bluePicks || [] },
    );
    const redPlayers = attachRosterAndPicks(
        buildRows('red', redKdaLines, redScoreLines, redLevelLines, redNameLines),
        { players: context.redPlayers || [], picks: context.redPicks || [] },
    );

    const header = parseHeaderStats(bannerOcr.text, bannerOcr.words, bannerCrop.width);
    const gameTime = parseDurationSeconds(durationOcr.text) || header.gameTime;
    const battleId = extractBattleIdFromText(`${footerOcr.text}\n${durationOcr.text}`) || '';

    const rawText = [
        bannerOcr.text,
        durationOcr.text,
        footerOcr.text,
        blueKdaOcr.text,
        redKdaOcr.text,
        blueNameOcr.text,
        redNameOcr.text,
    ].join('\n');

    return finalizePostMatchStats({
        battleId,
        gameTime,
        winnerSide: header.winnerSide,
        headerBlueKills: header.blueKills,
        headerRedKills: header.redKills,
        bluePlayers,
        redPlayers,
        rawText,
    });
}

async function runFallbackSparseOcr(worker, PSM, img, context, onProgress) {
    await worker.setParameters({
        tessedit_pageseg_mode: PSM.SPARSE_TEXT,
        tessedit_char_whitelist: '',
        preserve_interword_spaces: '1',
    });

    onProgress?.('Membaca header, durasi & skor kill...');
    const headerCrop = renderSingleBoxCanvas(img, 0, 0, img.naturalWidth, img.naturalHeight * 0.24, 2.0, 1.7);
    const headerRes = await worker.recognize(headerCrop.canvas, {}, { text: true, blocks: true });
    const headerText = headerRes?.data?.text || '';
    const headerWords = extractWordsFromPage(headerRes?.data);

    const quickMatchId = extractMatchIdFromText(headerText);
    if (quickMatchId) {
        return {
            mode: 'match_id',
            matchId: quickMatchId,
            battleId: extractBattleIdFromText(headerText),
        };
    }

    onProgress?.('Membaca statistik Tim Blue...');
    const blueCrop = renderSingleBoxCanvas(
        img,
        0,
        img.naturalHeight * 0.16,
        img.naturalWidth * 0.5,
        img.naturalHeight * 0.84,
        2.0,
        1.7,
    );
    const blueRes = await worker.recognize(blueCrop.canvas, {}, { text: true, blocks: true });
    const blueText = blueRes?.data?.text || '';
    const blueWords = extractWordsFromPage(blueRes?.data);

    onProgress?.('Membaca statistik Tim Red...');
    const redCrop = renderSingleBoxCanvas(
        img,
        img.naturalWidth * 0.5,
        img.naturalHeight * 0.16,
        img.naturalWidth * 0.5,
        img.naturalHeight * 0.84,
        2.0,
        1.7,
    );
    const redRes = await worker.recognize(redCrop.canvas, {}, { text: true, blocks: true });
    const redText = redRes?.data?.text || '';
    const redWords = extractWordsFromPage(redRes?.data);

    const combinedText = `${headerText}\n${blueText}\n${redText}`;
    const matchId = extractMatchIdFromText(combinedText);
    const battleId = extractBattleIdFromText(combinedText);

    if (matchId) {
        return {
            mode: 'match_id',
            matchId,
            battleId,
        };
    }

    const header = parseHeaderStats(headerText, headerWords, headerCrop.width);
    const bluePlayers = parseTeamPanelWords(blueWords, blueCrop.width, blueCrop.height, 'blue', {
        players: context.bluePlayers || [],
        picks: context.bluePicks || [],
    });
    const redPlayers = parseTeamPanelWords(redWords, redCrop.width, redCrop.height, 'red', {
        players: context.redPlayers || [],
        picks: context.redPicks || [],
    });

    return finalizePostMatchStats({
        battleId: battleId || '',
        gameTime: header.gameTime,
        winnerSide: header.winnerSide,
        headerBlueKills: header.blueKills,
        headerRedKills: header.redKills,
        bluePlayers,
        redPlayers,
        rawText: combinedText,
    });
}

export async function scanMlbbScreenshot(file, context = {}, onProgress = null) {
    const { createWorker, PSM } = await import('tesseract.js');
    const { img, revoke } = await loadImageFromFile(file);

    let worker = null;
    try {
        onProgress?.('Menyiapkan mesin OCR...');
        worker = await createWorker('eng');

        const geom = detectScoreboardGeometry(img);
        if (geom) {
            const gridResult = await runPrecisionGridOcr(worker, PSM, img, geom, context, onProgress);
            if (gridResult.mode === 'match_id' || gridResult.detectedKdaCount >= 4) {
                return gridResult;
            }
        }

        return await runFallbackSparseOcr(worker, PSM, img, context, onProgress);
    } finally {
        revoke();
        if (worker) {
            await worker.terminate().catch(() => {});
        }
    }
}

export async function readMatchIdFromImage(file) {
    const result = await scanMlbbScreenshot(file);
    return { matchId: result.matchId || null, battleId: result.battleId || null };
}
