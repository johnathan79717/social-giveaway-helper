// Core logic for X Prize Helper

/**
 * Finds the integer in [minVal, maxVal] that is not in takenNumbers
 * and maximizes the count of integers for which it is the closest chosen number.
 */
function findBestNumber(takenNumbers, minVal, maxVal) {
    // Filter and sort unique taken numbers
    const taken = [...new Set(takenNumbers)]
        .filter(x => x >= minVal && x <= maxVal)
        .sort((a, b) => a - b);

    let bestCandidates = [];
    let maxWinCount = -1;

    // Brute force candidates in range since range is usually small (e.g. 1-100)
    for (let candidate = minVal; candidate <= maxVal; candidate++) {
        if (taken.includes(candidate)) continue;

        let wins = 0;
        const currentTaken = [...taken, candidate].sort((a, b) => a - b);

        // Check every number in the range to see who wins
        for (let y = minVal; y <= maxVal; y++) {
            let closestDist = Infinity;
            let closestVals = [];

            for (const t of currentTaken) {
                const dist = Math.abs(y - t);
                if (dist < closestDist) {
                    closestDist = dist;
                    closestVals = [t];
                } else if (dist === closestDist) {
                    closestVals.push(t);
                }
            }

            // If candidate is unique closest
            if (closestVals.length === 1 && closestVals[0] === candidate) {
                wins += 1;
            } else if (closestVals.includes(candidate)) {
                // Tied. Count as partial or 0? 0.5 for fairness.
                wins += 0.5;
            }
        }

        if (wins > maxWinCount) {
            maxWinCount = wins;
            bestCandidates = [candidate];
        } else if (wins === maxWinCount) {
            bestCandidates.push(candidate);
        }
    }

    let warning = null;

    // Fallback: If all numbers are taken
    if (bestCandidates.length === 0) {
        warning = "All numbers taken. Suggesting least picked.";
        // Count frequencies of each number in the valid range
        const counts = {};
        for (let i = minVal; i <= maxVal; i++) counts[i] = 0;

        takenNumbers.forEach(n => {
            if (n >= minVal && n <= maxVal) {
                counts[n]++;
            }
        });

        // Find min count
        let minCount = Infinity;

        for (let i = minVal; i <= maxVal; i++) {
            if (counts[i] < minCount) {
                minCount = counts[i];
            }
        }

        // Collect all numbers with minCount
        for (let i = minVal; i <= maxVal; i++) {
            if (counts[i] === minCount) {
                bestCandidates.push(i);
            }
        }

        maxWinCount = 0; // No "gap" wins, purely frequency based
    }

    return {
        bestCandidates: bestCandidates,
        winCount: maxWinCount,
        takenCount: taken.length,
        takenNumbers: taken,
        warning: warning
    };
}

/**
 * Counts occurances of keywords in texts (case insensitive).
 */
function countFrequencies(texts, keywords) {
    const counts = {};
    keywords.forEach(k => counts[k] = 0);

    const normalizedTexts = texts.map(t => t.toLowerCase());

    for (const text of normalizedTexts) {
        for (const k of keywords) {
            if (text.includes(k.toLowerCase())) {
                counts[k]++;
            }
        }
    }
    return counts;
}

/**
 * Finds 'count' Pokemon from 'allPokemon' that are NOT mentioned in 'texts'.
 */
function findMissingPokemon(texts, allPokemon, count = 5) {
    if (!allPokemon || !Array.isArray(allPokemon)) {
        return { error: "Pokemon list not found." };
    }

    // Normalize texts for faster lookup
    // Join all texts to avoid looping through array for every pokemon
    const combinedText = texts.join(' ').toLowerCase();

    const missing = [];

    // Shuffle allPokemon to get random results each time if we stop early, 
    // or just collect all missing and sample? 
    // Collecting all missing is safer then sampling.

    const unmentioned = [];

    for (const originalName of allPokemon) {
        // Simple case-insensitive check. 
        // Note: This matches partial words (e.g. "Mew" in "Mewtwo").
        // For robustness, regex with word boundaries is better, but slower.
        // Given the use case, word boundary is important to avoid false positives.

        const name = originalName.toLowerCase();
        // Escape special regex chars in name if any (mostly fine for Pokemon names)
        const escapedName = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const regex = new RegExp(`\\b${escapedName}\\b`, 'i');

        if (!regex.test(combinedText)) {
            unmentioned.push(originalName);
        }
    }

    // Pick 'count' random ones
    const result = [];
    const pool = [...unmentioned];

    for (let i = 0; i < count; i++) {
        if (pool.length === 0) break;
        const idx = Math.floor(Math.random() * pool.length);
        result.push(pool[idx]);
        pool.splice(idx, 1);
    }

    return {
        found: result,
        totalMissing: unmentioned.length,
        totalChecked: allPokemon.length
    };
}

window.XLogic = {
    findBestNumber,
    countFrequencies,
    findMissingPokemon
};
