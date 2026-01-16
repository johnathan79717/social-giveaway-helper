document.addEventListener('DOMContentLoaded', () => {
    const startBtn = document.getElementById('startBtn');
    const stopBtn = document.getElementById('stopBtn');
    const statusDiv = document.getElementById('status');
    const resultsDiv = document.getElementById('results');

    // UI Toggles
    const mode1Radio = document.getElementById('mode1');
    const mode2Radio = document.getElementById('mode2');
    const mode3Radio = document.getElementById('mode3');
    const mode1Inputs = document.getElementById('mode1-inputs');
    const mode2Inputs = document.getElementById('mode2-inputs');
    const mode3Inputs = document.getElementById('mode3-inputs');

    // Inputs
    const minInput = document.getElementById('minVal');
    const maxInput = document.getElementById('maxVal');
    const kwInput = document.getElementById('keywords');
    const debugBtn = document.getElementById('debugBtn');

    // DEBUG Export Listener
    if (debugBtn) {
        debugBtn.addEventListener('click', async () => {
            const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
            if (!tab) return;

            // If content script is alive, ask it for state
            chrome.tabs.sendMessage(tab.id, { action: "GET_DEBUG_DUMP" }, (response) => {
                let report = {};

                // Get storage for debug
                chrome.storage.local.get(null, (items) => {
                    // Check for error from sendMessage first
                    if (chrome.runtime.lastError) {
                        report = { error: "Content script not reachable. Try refreshing the page." };
                    } else {
                        report = {
                            popupUrl: tab.url,
                            popupNormalized: normalizeUrl(tab.url),
                            storageSettings: items,
                            contentResponse: response || "No response"
                        };
                    }

                    const text = JSON.stringify(report, null, 2);
                    navigator.clipboard.writeText(text).then(() => {
                        debugBtn.textContent = "Copied!";
                        setTimeout(() => debugBtn.textContent = "[Copy Debug Info]", 2000);
                    });
                });
            });
        });
    }

    // Load saved settings
    chrome.storage.local.get(['minVal', 'maxVal', 'keywords', 'mode'], (result) => {
        if (result.minVal) minInput.value = result.minVal;
        if (result.maxVal) maxInput.value = result.maxVal;
        if (result.keywords) kwInput.value = result.keywords;

        if (result.mode == '2') {
            mode2Radio.checked = true;
            mode1Inputs.classList.remove('active');
            mode2Inputs.classList.add('active');
            mode3Inputs.classList.remove('active');
        } else if (result.mode == '3') {
            mode3Radio.checked = true;
            mode1Inputs.classList.remove('active');
            mode2Inputs.classList.remove('active');
            mode3Inputs.classList.add('active');
        } else {
            // Default Mode 1 matches HTML default, but ensuring consistency
            mode1Radio.checked = true;
            mode1Inputs.classList.add('active');
            mode2Inputs.classList.remove('active');
            mode3Inputs.classList.remove('active');
        }

        // NOW check status, after mode is restored
        // We pass local settings for debugging help
        checkRunningStatus(result);
    });

    // Save settings on change
    function saveSettings() {
        let currentMode = '1';
        if (mode2Radio.checked) currentMode = '2';
        if (mode3Radio.checked) currentMode = '3';

        chrome.storage.local.set({
            minVal: minInput.value,
            maxVal: maxInput.value,
            keywords: kwInput.value,
            mode: currentMode
        });
    }

    minInput.addEventListener('input', saveSettings);
    maxInput.addEventListener('input', saveSettings);
    kwInput.addEventListener('input', saveSettings);



    async function checkRunningStatus(loadedSettings) {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        // Allow X, Twitter, and Reddit
        const isX = tab && (tab.url.includes("x.com") || tab.url.includes("twitter.com"));
        const isReddit = tab && tab.url.includes("reddit.com");

        if (!isX && !isReddit) return;

        chrome.tabs.sendMessage(tab.id, { action: "CHECK_STATUS" }, (response) => {
            if (chrome.runtime.lastError) {
                // Content script probably not loaded yet
                return;
            }
            if (response) {
                // Robust URL Check
                const currentUrl = normalizeUrl(tab.url);
                const dataUrl = normalizeUrl(response.scrapedUrl);

                if (dataUrl && currentUrl !== dataUrl) {
                    console.log("URL Mismatch. Resetting content script.");
                    chrome.tabs.sendMessage(tab.id, { action: "RESET" });
                    return;
                }

                if (response.isScraping) {
                    // Restore scraping UI
                    startBtn.style.display = 'none';
                    stopBtn.style.display = 'block';
                    statusDiv.textContent = `Resumed... (Scraped: ${response.count})`;
                } else if (response.texts && response.texts.length > 0) {
                    // Restore finished state.
                    startBtn.style.display = 'block';
                    stopBtn.style.display = 'none';
                    statusDiv.textContent = `Previous run: ${response.texts.length} comments found.`;

                    // Auto-analyze
                    analyzeData(response.texts, loadedSettings);
                }
            }
        });
    }

    function normalizeUrl(url) {
        if (!url) return "";
        try {
            const u = new URL(url);
            // Canonicalize hostname (x.com vs twitter.com)
            let host = u.hostname.replace("www.", "");
            if (host === "twitter.com") host = "x.com";

            // Return only host + path (ignore ?s=20 etc)
            return host + u.pathname;
        } catch (e) {
            return url;
        }
    }

    mode1Radio.addEventListener('change', () => {
        mode1Inputs.classList.add('active');
        mode2Inputs.classList.remove('active');
        mode3Inputs.classList.remove('active');
        saveSettings();
    });

    mode2Radio.addEventListener('change', () => {
        mode1Inputs.classList.remove('active');
        mode2Inputs.classList.add('active');
        mode3Inputs.classList.remove('active');
        saveSettings();
    });

    mode3Radio.addEventListener('change', () => {
        mode1Inputs.classList.remove('active');
        mode2Inputs.classList.remove('active');
        mode3Inputs.classList.add('active');
        saveSettings();
    });

    // START
    startBtn.addEventListener('click', async () => {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

        const isX = tab.url.includes("x.com") || tab.url.includes("twitter.com");
        const isReddit = tab.url.includes("reddit.com");

        if (!isX && !isReddit) {
            statusDiv.textContent = "Error: Please open an X/Twitter or Reddit post.";
            return;
        }

        // Inject content script if not already running (simplified check)
        // We'll just request start.

        startBtn.style.display = 'none';
        stopBtn.style.display = 'block';
        resultsDiv.style.display = 'none';
        statusDiv.textContent = "Initializing scraper...";

        chrome.tabs.sendMessage(tab.id, { action: "START_SCRAPE" }, (response) => {
            if (chrome.runtime.lastError) {
                statusDiv.textContent = "Error: Refresh page and try again.";
                console.error(chrome.runtime.lastError);
                resetUI();
            } else {
                statusDiv.textContent = "Scraping... (Scrolls: 0)";
            }
        });
    });

    // STOP
    stopBtn.addEventListener('click', () => {
        stopScraping();
    });

    function stopScraping() {
        chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
            if (tabs[0]) {
                chrome.tabs.sendMessage(tabs[0].id, { action: "STOP_SCRAPE" });
            }
        });
    }

    function resetUI() {
        startBtn.style.display = 'block';
        stopBtn.style.display = 'none';
    }

    // Message Listener from Content Script
    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
        if (message.action === "UPDATE_STATUS") {
            statusDiv.textContent = `Scraped ${message.count} tweets/comments... (Scrolls: ${message.scrolls})`;
        } else if (message.action === "SCRAPE_COMPLETE") {
            resetUI();
            statusDiv.textContent = `Done! Analyzed ${message.texts.length} items.`;
            analyzeData(message.texts);
        }
    });

    function analyzeData(texts, debugSettings) {
        let output = "";

        // DEBUG: Force check current UI state
        // If debugSettings passed, we can double check, but UI should be source of truth now.

        if (mode1Radio.checked) {
            // Number Guess
            const min = parseInt(document.getElementById('minVal').value);
            const max = parseInt(document.getElementById('maxVal').value);

            // Extract numbers & track debug info
            const nums = [];
            const ignoredTexts = [];

            const regex = /\b\d+\b/g;
            texts.forEach(t => {
                const matches = t.match(regex);
                let foundValid = false;

                if (matches) {
                    matches.forEach(m => {
                        const val = parseInt(m);
                        if (val >= min && val <= max) {
                            nums.push(val);
                            foundValid = true;
                        }
                    });
                }

                if (!foundValid) {
                    // Start of tweet text (truncated)
                    ignoredTexts.push(t.substring(0, 50).replace(/\n/g, ' ') + (t.length > 50 ? "..." : ""));
                }
            });

            const result = window.XLogic.findBestNumber(nums, min, max);

            output += `Total Valid Numbers: ${nums.length}\n`;

            // Frequency calculation
            const counts = {};
            // Initialize count for found numbers
            nums.forEach(n => counts[n] = (counts[n] || 0) + 1);

            // Group by count
            const byCount = {};

            // Add valid numbers
            Object.keys(counts).forEach(num => {
                const c = counts[num];
                if (!byCount[c]) byCount[c] = [];
                byCount[c].push(num);
            });

            // Find missing numbers (0 times)
            if (!isNaN(min) && !isNaN(max)) {
                for (let i = min; i <= max; i++) {
                    if (!counts[i]) {
                        if (!byCount[0]) byCount[0] = [];
                        byCount[0].push(i);
                    }
                }
            }

            output += "Frequency:\n";
            // Sort counts descending
            Object.keys(byCount).sort((a, b) => parseInt(b) - parseInt(a)).forEach(c => {
                const numbers = byCount[c].sort((a, b) => parseInt(a) - parseInt(b)).join(', ');
                const label = c == 1 ? "time" : "times";
                output += `  ${c} ${label}: ${numbers}\n`;
            });

            output += "\n";

            if (result.warning) {
                output += `⚠️ ${result.warning}\n`;
            }

            const candidates = result.bestCandidates;
            const randomPick = candidates[Math.floor(Math.random() * candidates.length)];

            if (candidates.length > 1) {
                output += `🏆 Best Picks (Tied): ${candidates.join(', ')}\n`;
                output += `🎲 Random Recommendation: ${randomPick}\n`;
            } else {
                output += `🏆 Best Pick: ${candidates[0]}\n`;
            }

            output += `(Win Count Score: ${result.winCount})\n\n`;

            // Debug Output
            if (ignoredTexts.length > 0) {
                output += `--- DEBUG: Ignored Comments (${ignoredTexts.length}) ---\n`;
                // Show first 10 for brevity
                ignoredTexts.slice(0, 10).forEach(txt => {
                    output += `[x] ${txt}\n`;
                });
                if (ignoredTexts.length > 10) output += `... plus ${ignoredTexts.length - 10} more.`;
            }

        } else if (mode2Radio.checked) {
            // Prize Frequency
            const rawKeywords = document.getElementById('keywords').value;
            const keywords = rawKeywords.split(',').map(s => s.trim()).filter(s => s);

            if (keywords.length === 0) {
                output = "No keywords provided.";
            } else {
                const counts = window.XLogic.countFrequencies(texts, keywords);
                const sorted = Object.entries(counts).sort((a, b) => a[1] - b[1]);

                output += "Frequency (Low is better?):\n";
                sorted.forEach(([k, v]) => {
                    output += `- ${k}: ${v}\n`;
                });

                if (sorted.length > 0) {
                    output += `\nLeast requested: ${sorted[0][0]}`;
                }
            }
        } else if (mode3Radio.checked) {
            // Reddit Giveaway
            if (!window.ALL_POKEMON) {
                output = "Error: Pokemon data not loaded.";
            } else {
                const result = window.XLogic.findMissingPokemon(texts, window.ALL_POKEMON, 5);
                if (result.error) {
                    output = `Error: ${result.error}`;
                } else {
                    output += `Found ${result.found.length} unmentioned Pokemon:\n\n`;
                    result.found.forEach((p, index) => {
                        output += `${index + 1}. ${p}\n`;
                    });
                    output += `\n(Checked against ${result.totalChecked} Pokemon. ${result.totalMissing} were not found in comments.)`;
                }
            }
        }

        resultsDiv.textContent = output;
        resultsDiv.style.display = 'block';
    }
});
