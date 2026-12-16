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
    'quit',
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
    'all',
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

    // Winner side detection: centered VICTORY/DEFEAT is always from Blue (left) perspective;
    // only a far-right VICTORY (> 72% width) indicates Red-side Victory.
    let winnerSide = null;
    for (const word of headerWords) {
        const lower = word.text.toLowerCase().replace(/[^a-z]/g, '');
        const centerX = ((word.bbox.x0 + word.bbox.x1) / 2) / Math.max(1, cropWidth);
        if (lower.includes('victor') || lower === 'menang') {
            winnerSide = centerX > 0.72 ? 'red' : 'blue';
            break;
        }
        if (lower.includes('defeat') || lower === 'kalah') {
            winnerSide = centerX > 0.72 ? 'blue' : 'red';
            break;
        }
    }
    if (!winnerSide) {
        if (/\b(?:victor[yv]|menang)\b/i.test(source)) {
            winnerSide = 'blue';
        } else if (/\b(?:defeat|kalah)\b/i.test(source)) {
            winnerSide = 'red';
        }
    }

    // Total team kills from header: e.g. "27 VICTORY 13" or "21' VICTORY 10".
    let blueKills = null;
    let redKills = null;
    const bannerMatch = source.match(
        /\b(\d{1,2})['"`’]?\s+(?:victor[yv]|defeat|menang|kalah|vs|-|—)\s+(\d{1,2})\b/i,
    );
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
            if (centerX >= 0.05 && centerX <= 0.44) {
                leftCandidates.push({ value, height, centerX });
            } else if (centerX >= 0.56 && centerX <= 0.95) {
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

    const decMatch = raw.match(/(\d{1,2})\s*[.,]\s*(\d)/);
    if (decMatch) {
        const val = Number(`${decMatch[1]}.${decMatch[2]}`);
        if (val >= 2.5 && val <= 20.0) {
            return val;
        }
    }

    const spacedMatch = raw.match(/\b(\d{1,2})\s+(\d)\b/);
    if (spacedMatch) {
        const val = Number(`${spacedMatch[1]}.${spacedMatch[2]}`);
        if (val >= 2.5 && val <= 20.0) {
            return val;
        }
    }

    const digits = raw.replace(/[^0-9]/g, '');
    if (digits.length === 3) {
        const val = Number(`${digits.slice(0, 2)}.${digits[2]}`);
        if (val >= 10.0 && val <= 20.0) {
            return val;
        }
    }
    if (digits.length === 2) {
        const val = Number(`${digits[0]}.${digits[1]}`);
        if (val >= 2.5 && val <= 9.9) {
            return val;
        }
    }

    return null;
}

export function parseLevelToken(text, gameTimeSeconds = 0) {
    const raw = String(text || '').replace(/[^0-9]/g, '');
    if (!raw) {
        return null;
    }
    let val = null;
    if (raw.length === 1 || raw.length === 2) {
        const n = Number(raw);
        if (n >= 1 && n <= 15) {
            val = n;
        }
    } else if (raw.length >= 2) {
        const prefix2 = Number(raw.slice(0, 2));
        if (prefix2 >= 10 && prefix2 <= 15) {
            val = prefix2;
        }
    }

    if (val === null) {
        return null;
    }

    // In games lasting >= 8 minutes, a single-digit OCR reading 0..5 on a bright portrait corner
    // is a clipped leading "1" (e.g. "15" -> "5", "12" -> "2", "11" -> "1").
    if (gameTimeSeconds >= 480 && val <= 5) {
        return 10 + val;
    }

    return val;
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
        const slash = token.match(/^(\d{1,2})[/\\|](\d{1,2})[/\\|](\d{1,2})$/);
        if (slash && killNum === null) {
            killNum = Number(slash[1]);
            deadNum = Number(slash[2]);
            assistNum = Number(slash[3]);
            continue;
        }

        const kGold = token.match(/^(\d{1,2}[.,]\d)[kK]$/);
        if (kGold && goldTotal === null) {
            goldTotal = Math.round(Number(kGold[1].replace(',', '.')) * 1000);
            continue;
        }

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
        const triplet = side === 'blue' ? remaining.slice(-3) : remaining.slice(0, 3);
        killNum = triplet[0];
        deadNum = triplet[1];
        assistNum = triplet[2];
    }

    return { killNum, deadNum, assistNum, goldTotal };
}

function cleanOcrIgn(raw) {
    let cleaned = String(raw || '')
        .replace(/^[\s@&©®™•·*°<>|«»]+/, '')
        .replace(/[\s@&©®™•·*°«»]+$/, '')
        .replace(/\s+/g, ' ')
        .trim();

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
 * Sample brightest non-cyan glyph pixels inside a word's bbox to detect warm gold clan tags.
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
 * Secondary word-level safety pass to strip any residual warm gold clan tag token.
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
        while (remaining.length > 1) {
            const head = remaining[0];
            const cleanToken = head.word.text.replace(/[^a-zA-Z0-9]/g, '');
            if (cleanToken.length === 0 || (cleanToken.length <= 8 && isWarmClanWord(head.metrics, remaining.slice(1)))) {
                remaining.shift();
                continue;
            }
            break;
        }
    } else {
        while (remaining.length > 1) {
            const tail = remaining[remaining.length - 1];
            const cleanToken = tail.word.text.replace(/[^a-zA-Z0-9]/g, '');
            const isCyanGenderIcon = cleanToken.length <= 2 && tail.metrics !== null && tail.metrics.avgRB <= -110;
            if (
                cleanToken.length === 0 ||
                isCyanGenderIcon ||
                (cleanToken.length <= 8 && isWarmClanWord(tail.metrics, remaining.slice(0, -1)))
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
    return {
        hasStat:
            killNum !== null ||
            goldTotal !== null ||
            score !== null ||
            isMvp ||
            heroHurtRate !== null ||
            ocrName.length >= 2,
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

function attachRosterAndPicks(parsedRows, rosterHints = {}, fallbackLevel = 15) {
    const rosterPlayers = Array.isArray(rosterHints.players) ? rosterHints.players : [];
    const rosterPicks = Array.isArray(rosterHints.picks) ? rosterHints.picks : [];
    const usedRosterSlots = new Set();

    // Compute median of valid detected levels for this team so missing level slots get a realistic value.
    const validLevels = parsedRows.map((r) => r.maxLevel).filter((lv) => Number.isFinite(lv) && lv >= 1 && lv <= 15);
    validLevels.sort((a, b) => a - b);
    const teamFallbackLevel =
        validLevels.length > 0 ? validLevels[Math.floor(validLevels.length / 2)] : fallbackLevel;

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
            max_level: row.maxLevel ?? teamFallbackLevel,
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
 * Erase warm gold squad/clan tags and saturated gender icons at ORIGINAL 1x pixel
 * resolution before upscaling so even tightly touching tags ("TLPHkaelqt.", "Ymier**TC")
 * are cleanly removed while cool-white IGNs stay 100% intact.
 */
function buildCleanedNameCrop1x(img, sx, sy, cw, ch, side) {
    const crop = document.createElement('canvas');
    crop.width = cw;
    crop.height = ch;
    const ctx = crop.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, sx, sy, cw, ch, 0, 0, cw, ch);

    const imageData = ctx.getImageData(0, 0, cw, ch);
    const data = imageData.data;
    const count = cw * ch;
    if (count === 0) {
        return crop;
    }

    const lums = new Float32Array(count);
    for (let i = 0, p = 0; i < data.length; i += 4, p++) {
        lums[p] = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    }

    const sortedLums = Array.from(lums).sort((a, b) => a - b);
    const bgLum = sortedLums[Math.floor(sortedLums.length * 0.25)] ?? 35;
    const fgThresh = bgLum + 24;
    const isHighlightedBlue = side === 'blue' && bgLum > 90;

    // Determine row's cool IGN reference color from the coolest 30th percentile of foreground pixels.
    const fgRBs = [];
    const fgGBs = [];
    for (let i = 0, p = 0; i < data.length; i += 4, p++) {
        if (lums[p] < fgThresh) {
            continue;
        }
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];
        const rb = r - b;
        const gb = g - b;
        const isIcon =
            (!isHighlightedBlue && rb < -105 && b > 175) || (r - g > 38 && b - g > 12);
        if (isIcon) {
            continue;
        }
        fgRBs.push(rb);
        fgGBs.push(gb);
    }

    if (fgRBs.length < 10) {
        return crop;
    }
    fgRBs.sort((a, b) => a - b);
    fgGBs.sort((a, b) => a - b);
    const ignRB = fgRBs[Math.floor(fgRBs.length * 0.3)];
    const ignGB = fgGBs[Math.floor(fgGBs.length * 0.3)];

    // Classify every 1x vertical column as empty / clan / ign.
    const colType = new Array(cw);
    for (let px = 0; px < cw; px++) {
        let warm = 0;
        let icon = 0;
        let ign = 0;
        for (let py = 0; py < ch; py++) {
            const p = py * cw + px;
            if (lums[p] < fgThresh) {
                continue;
            }
            const idx = p * 4;
            const r = data[idx];
            const g = data[idx + 1];
            const b = data[idx + 2];
            const rb = r - b;
            const gb = g - b;

            const isIcon =
                (!isHighlightedBlue && rb < -105 && b > 175) || (r - g > 38 && b - g > 12);
            const isWarm = isHighlightedBlue
                ? rb - ignRB >= 28 || (rb >= 4 && gb >= -4)
                : (rb - ignRB >= 22 && gb - ignGB >= 14) || (rb >= 4 && gb >= -4);

            if (isIcon) {
                icon++;
            } else if (isWarm) {
                warm++;
            } else {
                ign++;
            }
        }
        if (warm + icon + ign === 0) {
            colType[px] = 'empty';
        } else if (warm + icon >= ign) {
            colType[px] = 'clan';
        } else {
            colType[px] = 'ign';
        }
    }

    const bgVal = Math.max(0, Math.min(255, Math.round(bgLum)));
    const eraseRange = (xFrom, xTo) => {
        for (let px = xFrom; px <= xTo; px++) {
            for (let py = 0; py < ch; py++) {
                const idx = (py * cw + px) * 4;
                data[idx] = bgVal;
                data[idx + 1] = bgVal;
                data[idx + 2] = bgVal;
            }
        }
        ctx.putImageData(imageData, 0, 0);
    };

    if (side === 'blue') {
        let ignRun = 0;
        let ignStart = -1;
        let sawClan = false;
        for (let px = 0; px < cw; px++) {
            if (colType[px] === 'ign') {
                if (ignRun === 0) {
                    ignStart = px;
                }
                ignRun++;
                if (ignRun >= 5) {
                    break;
                }
            } else if (colType[px] === 'clan') {
                sawClan = true;
                ignRun = 0;
                ignStart = -1;
            }
        }
        if (sawClan && ignStart > 0 && ignStart < cw * 0.72) {
            eraseRange(0, ignStart - 1);
        }
    } else {
        let ignRun = 0;
        let ignEnd = cw;
        let sawClan = false;
        for (let px = cw - 1; px >= 0; px--) {
            if (colType[px] === 'ign') {
                if (ignRun === 0) {
                    ignEnd = px;
                }
                ignRun++;
                if (ignRun >= 5) {
                    break;
                }
            } else if (colType[px] === 'clan') {
                sawClan = true;
                ignRun = 0;
                ignEnd = cw;
            }
        }
        if (sawClan && ignEnd < cw - 1 && ignEnd > cw * 0.25) {
            eraseRange(ignEnd + 1, cw - 1);
        }
    }

    return crop;
}

/**
 * Auto-detect MLBB's Blue/Red column header bar AND the 8 white header icons
 * (`⚔ 💀 ✊ $` on Blue and `$ ⚔ 💀 ✊` on Red) so every column crop self-calibrates
 * across 16:9, 18:9, 19.5:9, 20:9, 21:9, and tablet aspect ratios.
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

    // Locate the 8 bright white column icons inside the Blue/Red header bar.
    const iconStartX = Math.max(0, Math.round(centerX - h * 0.55));
    const iconEndX = Math.min(w - 1, Math.round(centerX + h * 0.55));
    const yIconStart = Math.max(0, barTop + 3 - scanYStart);
    const yIconEnd = Math.min(scanH - 1, barBottom - 3 - scanYStart);

    const clusters = [];
    let inCluster = false;
    let cStart = 0;

    for (let x = iconStartX; x <= iconEndX; x++) {
        let bright = 0;
        for (let dy = yIconStart; dy <= yIconEnd; dy++) {
            const idx = (dy * w + x) * 4;
            if (band[idx] > 195 && band[idx + 1] > 195 && band[idx + 2] > 195) {
                bright++;
            }
        }
        if (bright >= 2 && !inCluster) {
            inCluster = true;
            cStart = x;
        } else if (bright < 2 && inCluster) {
            inCluster = false;
            if (x - cStart >= 2) {
                const mid = (cStart + x - 1) / 2;
                const prev = clusters[clusters.length - 1];
                if (prev && mid - prev.mid < h * 0.022) {
                    prev.end = x - 1;
                    prev.mid = (prev.start + prev.end) / 2;
                } else {
                    clusters.push({ start: cStart, end: x - 1, mid });
                }
            }
        }
    }

    const leftIcons = clusters.filter((c) => c.mid < centerX - h * 0.08).sort((a, b) => a.mid - b.mid);
    const rightIcons = clusters.filter((c) => c.mid > centerX + h * 0.08).sort((a, b) => a.mid - b.mid);

    const aspect = w / h;
    const defaultShift = aspect > 2.0 ? 0.396 : 0.326;
    const defaultGold = aspect > 2.0 ? 0.238 : 0.168;

    const blueFour = leftIcons.length >= 4 ? leftIcons.slice(-4) : null;
    const redFour = rightIcons.length >= 4 ? rightIcons.slice(0, 4) : null;

    const blueK = blueFour ? blueFour[0].mid : centerX - h * defaultShift;
    const blueGold = blueFour ? blueFour[3].mid : centerX - h * defaultGold;
    const redGold = redFour ? redFour[0].mid : centerX + h * defaultGold;
    const redA = redFour ? redFour[3].mid : centerX + h * defaultShift;

    const blueMedalCenter = centerX + (blueGold - centerX) * 0.45;
    const redMedalCenter = centerX + (redGold - centerX) * 0.45;

    const rowH = h * 0.1288;

    // Detect crimson-red MVP ribbon pixel density in each side's 5 medal slots.
    const detectMvpRow = (medalCenterX) => {
        const mx0 = Math.max(0, Math.round(medalCenterX - h * 0.045));
        const mx1 = Math.min(w - 1, Math.round(medalCenterX + h * 0.045));
        const mw = Math.max(1, mx1 - mx0 + 1);
        let bestRow = -1;
        let bestRed = 0;

        for (let r = 0; r < 5; r++) {
            const my0 = Math.max(0, Math.round(barBottom + r * rowH + 0.44 * rowH));
            const my1 = Math.min(h - 1, Math.round(barBottom + r * rowH + 0.72 * rowH));
            const mh = Math.max(1, my1 - my0 + 1);
            const medalData = ctx.getImageData(mx0, my0, mw, mh).data;
            let redCount = 0;
            for (let i = 0; i < medalData.length; i += 4) {
                if (
                    medalData[i] > 135 &&
                    medalData[i] - medalData[i + 1] > 55 &&
                    medalData[i] - medalData[i + 2] > 55
                ) {
                    redCount++;
                }
            }
            if (redCount > bestRed) {
                bestRed = redCount;
                bestRow = r;
            }
        }

        return bestRed >= 15 ? bestRow : -1;
    };

    return {
        w,
        h,
        centerX,
        barTop,
        barBottom,
        rowH,
        blueK,
        blueGold,
        redGold,
        redA,
        blueMedalCenter,
        redMedalCenter,
        blueMvpRow: detectMvpRow(blueMedalCenter),
        redMvpRow: detectMvpRow(redMedalCenter),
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

function renderStackedAbsRowsCanvas(
    img,
    geom,
    sxAbs,
    exAbs,
    yOffStart,
    yOffEnd,
    scale = 4.0,
    contrast = 2.1,
    eraseClanSide = '',
) {
    const sx = Math.max(0, Math.min(geom.w - 1, Math.round(sxAbs)));
    const ex = Math.max(sx + 1, Math.min(geom.w, Math.round(exAbs)));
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
    if (eraseClanSide) {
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
        if (eraseClanSide) {
            const clean1x = buildCleanedNameCrop1x(img, sx, sy, cw, ch, eraseClanSide);
            ctx.drawImage(clean1x, 0, 0, cw, ch, padX, dy, dw, dh);
            if (colorCtx) {
                colorCtx.drawImage(clean1x, 0, 0, cw, ch, padX, dy, dw, dh);
            }
        } else {
            ctx.drawImage(img, sx, sy, cw, ch, padX, dy, dw, dh);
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

    // When all 5 players' KDA were read cleanly, trust sum(kills) if header kill count is missing or wildly off.
    const resolveTeamKills = (headerKills, sumKills, detectedCount) => {
        if (headerKills === null) {
            return sumKills;
        }
        if (detectedCount === 5 && (headerKills < sumKills || headerKills - sumKills > 3)) {
            return sumKills;
        }
        return headerKills;
    };

    const blueKills = resolveTeamKills(headerBlueKills, sumBlueKills, detectedBlueKda);
    const redKills = resolveTeamKills(headerRedKills, sumRedKills, detectedRedKda);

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
                is_mvp: isWinningSide ? Boolean(p.is_mvp) : false,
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
    const recognizeBox = async (box, psm, whitelist = '') => {
        await worker.setParameters({
            tessedit_pageseg_mode: psm,
            tessedit_char_whitelist: whitelist,
            preserve_interword_spaces: '1',
        });
        const res = await worker.recognize(box.canvas, {}, { text: true, blocks: true });
        return {
            text: res?.data?.text || '',
            words: extractWordsFromPage(res?.data),
        };
    };

    const h = geom.h;
    const blueGoldRight = Math.min(geom.blueGold + h * 0.04, geom.blueMedalCenter - h * 0.044);
    const redGoldLeft = Math.max(geom.redGold - h * 0.04, geom.redMedalCenter + h * 0.044);

    onProgress?.('Membaca header, skor kill & durasi...');
    const bannerCrop = renderSingleBoxCanvas(
        img,
        geom.centerX - h * 0.5,
        h * 0.02,
        h * 1.0,
        Math.max(10, geom.barTop - h * 0.02),
        2.5,
        1.9,
    );
    const bannerOcr = await recognizeBox(bannerCrop, PSM.SINGLE_LINE);

    const durationCrop = renderSingleBoxCanvas(
        img,
        geom.centerX + h * 0.26,
        Math.max(0, geom.barTop - h * 0.06),
        geom.w - (geom.centerX + h * 0.26),
        h * 0.06,
        4.0,
        2.0,
    );
    const durationOcr = await recognizeBox(durationCrop, PSM.SINGLE_LINE);

    const footerCrop = renderSingleBoxCanvas(img, 0, h * 0.954, geom.w * 0.42, h * 0.046, 4.5, 2.0);
    const footerOcr = await recognizeBox(footerCrop, PSM.SINGLE_LINE, 'BattleIDbattleid0123456789 ');

    const quickMatchId = extractMatchIdFromText(`${bannerOcr.text}\n${durationOcr.text}\n${footerOcr.text}`);
    if (quickMatchId) {
        return {
            mode: 'match_id',
            matchId: quickMatchId,
            battleId: extractBattleIdFromText(footerOcr.text),
        };
    }

    const header = parseHeaderStats(bannerOcr.text, bannerOcr.words, bannerCrop.width);
    const gameTime = parseDurationSeconds(durationOcr.text) || header.gameTime;
    const battleId = extractBattleIdFromText(`${footerOcr.text}\n${durationOcr.text}`) || '';

    onProgress?.('Membaca K/D/A & Gold Tim Blue...');
    const blueKdaStrip = renderStackedAbsRowsCanvas(
        img,
        geom,
        geom.blueK - h * 0.017,
        blueGoldRight,
        0.08,
        0.44,
        4.0,
        2.1,
    );
    const blueKdaOcr = await recognizeBox(blueKdaStrip, PSM.SINGLE_BLOCK, '0123456789/.,kK ');
    const blueKdaLines = groupStackedWordsByRow(blueKdaOcr.words, blueKdaStrip.padY, blueKdaStrip.rowPitch);

    onProgress?.('Membaca K/D/A & Gold Tim Red...');
    const redKdaStrip = renderStackedAbsRowsCanvas(
        img,
        geom,
        redGoldLeft,
        geom.redA + h * 0.017,
        0.08,
        0.44,
        4.0,
        2.1,
    );
    const redKdaOcr = await recognizeBox(redKdaStrip, PSM.SINGLE_BLOCK, '0123456789/.,kK ');
    const redKdaLines = groupStackedWordsByRow(redKdaOcr.words, redKdaStrip.padY, redKdaStrip.rowPitch);

    onProgress?.('Membaca rating, MVP & level...');
    const blueScores = [];
    const redScores = [];
    const blueLevels = [];
    const redLevels = [];

    for (let r = 0; r < 5; r++) {
        const syScore = geom.barBottom + r * geom.rowH + 0.74 * geom.rowH;
        const shScore = 0.21 * geom.rowH;
        const bScoreCell = renderSingleBoxCanvas(img, geom.blueMedalCenter - h * 0.042, syScore, h * 0.084, shScore, 4.5, 2.1);
        const rScoreCell = renderSingleBoxCanvas(img, geom.redMedalCenter - h * 0.042, syScore, h * 0.084, shScore, 4.5, 2.1);
        blueScores.push(parseScoreToken((await recognizeBox(bScoreCell, PSM.SINGLE_LINE, '0123456789.')).text));
        redScores.push(parseScoreToken((await recognizeBox(rScoreCell, PSM.SINGLE_LINE, '0123456789.')).text));

        const syLvl = geom.barBottom + r * geom.rowH + 0.72 * geom.rowH;
        const shLvl = 0.25 * geom.rowH;
        const bLvlCell = renderSingleBoxCanvas(img, geom.blueK - h * 0.415, syLvl, h * 0.105, shLvl, 4.5, 2.1);
        const rLvlCell = renderSingleBoxCanvas(img, geom.redA + h * 0.31, syLvl, h * 0.105, shLvl, 4.5, 2.1);
        blueLevels.push(parseLevelToken((await recognizeBox(bLvlCell, PSM.SINGLE_LINE, '0123456789')).text, gameTime));
        redLevels.push(parseLevelToken((await recognizeBox(rLvlCell, PSM.SINGLE_LINE, '0123456789')).text, gameTime));
    }

    onProgress?.('Membaca nama pemain (IGN)...');
    const blueNameStrip = renderStackedAbsRowsCanvas(
        img,
        geom,
        geom.blueK - h * 0.26,
        geom.blueK - h * 0.02,
        0.06,
        0.44,
        3.5,
        2.0,
        'blue',
    );
    const blueNameOcr = await recognizeBox(blueNameStrip, PSM.SINGLE_BLOCK);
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

    const redNameStrip = renderStackedAbsRowsCanvas(
        img,
        geom,
        geom.redA + h * 0.02,
        geom.redA + h * 0.265,
        0.06,
        0.44,
        3.5,
        2.0,
        'red',
    );
    const redNameOcr = await recognizeBox(redNameStrip, PSM.SINGLE_BLOCK);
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

    const buildRows = (side, kdaLines, scores, levels, nameLines, mvpRow) =>
        [0, 1, 2, 3, 4].map((idx) => {
            const kda = parseKdaGoldRowText(kdaLines[idx], side);
            const ocrName = cleanOcrIgn(nameLines[idx]);
            return {
                ocrName,
                killNum: kda.killNum,
                deadNum: kda.deadNum,
                assistNum: kda.assistNum,
                goldTotal: kda.goldTotal,
                maxLevel: levels[idx],
                score: scores[idx],
                isMvp: mvpRow === idx,
                heroHurtRate: 0,
            };
        });

    const defaultFallbackLvl = gameTime >= 900 ? 15 : gameTime >= 600 ? 12 : 10;
    const bluePlayers = attachRosterAndPicks(
        buildRows('blue', blueKdaLines, blueScores, blueLevels, blueNameLines, geom.blueMvpRow),
        { players: context.bluePlayers || [], picks: context.bluePicks || [] },
        defaultFallbackLvl,
    );
    const redPlayers = attachRosterAndPicks(
        buildRows('red', redKdaLines, redScores, redLevels, redNameLines, geom.redMvpRow),
        { players: context.redPlayers || [], picks: context.redPicks || [] },
        defaultFallbackLvl,
    );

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
