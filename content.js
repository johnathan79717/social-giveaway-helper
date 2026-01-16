// Content Script

let isScraping = false;
let scrapedTexts = new Set();
let scrollInterval = null;
let scrollCount = 0;
let scrapedUrl = "";

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === "START_SCRAPE") {
        if (!isScraping) {
            startScraping();
            sendResponse({ status: "started" });
        } else {
            // Already scraping
            sendResponse({ status: "already_running" });
        }
    } else if (request.action === "STOP_SCRAPE") {
        stopScraping();
        sendResponse({ status: "stopped", texts: Array.from(scrapedTexts) });
    } else if (request.action === "CHECK_STATUS") {
        sendResponse({
            isScraping: isScraping,
            count: scrapedTexts.size,
            scrolls: scrollCount,
            texts: Array.from(scrapedTexts),
            scrapedUrl: scrapedUrl
        });
    } else if (request.action === "RESET") {
        isScraping = false;
        scrapedTexts = new Set();
        scrapedUrl = "";
        scrollCount = 0;
        if (scrollInterval) clearInterval(scrollInterval);
        sendResponse({ status: "reset" });
    } else if (request.action === "GET_DEBUG_DUMP") {
        sendResponse({
            isScraping,
            scrapedUrl,
            currentLocation: window.location.href,
            totalTexts: scrapedTexts.size,
            sampleTexts: Array.from(scrapedTexts).slice(0, 5)
        });
    }
});

function startScraping() {
    isScraping = true;
    scrapedTexts = new Set();
    scrollCount = 0;
    scrapedUrl = window.location.href;

    // Initial scrape
    scrapeCurrentView();

    let lastCount = 0;
    let noChangeIterations = 0;
    const MAX_NO_CHANGE = 3; // Stop after 3 unproductive scrolls (~6 seconds)

    scrollInterval = setInterval(() => {
        if (!isScraping) return;

        // 1. Scroll down
        window.scrollBy(0, 1500);
        scrollCount++;

        // 2. Try click "Show more" buttons
        clickShowMore();

        // 3. Scrape visible
        scrapeCurrentView();

        // Check progress
        const currentCount = scrapedTexts.size;
        if (currentCount === lastCount) {
            noChangeIterations++;
            console.log(`No new items found. Iteration: ${noChangeIterations}/${MAX_NO_CHANGE}`);
        } else {
            noChangeIterations = 0;
            lastCount = currentCount;
        }

        if (noChangeIterations >= MAX_NO_CHANGE) {
            console.log("Auto-stopping due to lack of new items.");
            stopScraping();
            return;
        }

        // 4. Report status
        chrome.runtime.sendMessage({
            action: "UPDATE_STATUS",
            count: scrapedTexts.size,
            scrolls: scrollCount
        });

    }, 2000); // Scroll every 2 seconds
}

function stopScraping() {
    isScraping = false;
    clearInterval(scrollInterval);

    // Final scrape
    scrapeCurrentView();

    // Send data back
    chrome.runtime.sendMessage({
        action: "SCRAPE_COMPLETE",
        texts: Array.from(scrapedTexts)
    });
}

function scrapeCurrentView() {
    // X uses data-testid="tweetText" for the content of tweets/replies
    const xElements = document.querySelectorAll('[data-testid="tweetText"]');
    xElements.forEach(el => {
        const text = el.innerText;
        if (text) {
            scrapedTexts.add(text);
        }
    });

    // Reddit Scraping
    // Modern Reddit (shreddit) often uses specific tags or classes
    // We try multiple selectors for robustness
    const redditSelectors = [
        'shreddit-comment', // New Reddit web component
        'div[data-testid="comment"]', // Sometimes used
        '.Comment', // Old/classic
        'div[id^="t1_"] .md' // Classic comment text
    ];

    redditSelectors.forEach(selector => {
        const elements = document.querySelectorAll(selector);
        elements.forEach(el => {
            // specialized extraction for shreddit-comment (it might have attributes or shadow dom, but usually innerText works if light dom)
            // For shreddit-comment, the text might be in a slot or inner div.
            // Let's try raw innerText first, but filter out metadata if possible.
            // Actually, shreddit-comment usually contains a <div slot="comment"> or specific structure.

            // If it's the "shreddit-comment" tag, we might need to dig.
            if (el.tagName && el.tagName.toLowerCase() === 'shreddit-comment') {
                // Try to find the content div inside
                const contentDiv = el.querySelector('[slot="comment"]');
                if (contentDiv) {
                    scrapedTexts.add(contentDiv.innerText);
                    return;
                }
                // Fallback likely shadow root or direct text?
                // Usually shreddit renders content in light dom.
            }

            const text = el.innerText;
            if (text) {
                scrapedTexts.add(text);
            }
        });
    });
}

function clickShowMore() {
    // X / Twitter Buttons
    const buttons = document.querySelectorAll('[role="button"]');
    for (let btn of buttons) {
        const text = btn.innerText;

        // "Show probable spam" check
        if (text && text.includes("probable spam")) {
            console.log("Found 'Show probable spam'. Clicking and scheduling stop...");
            try {
                btn.click();
                setTimeout(() => {
                    if (isScraping) {
                        stopScraping();
                    }
                }, 4000);
            } catch (e) { }
            return;
        }

        if (text && (text.includes("Show more replies") || text === "Show")) {
            try {
                btn.click();
            } catch (e) { }
        }
    }

    // Reddit "View more comments" or "Show more"
    // Usually standard <button> or <faceplate-partial>
    // Identifying "more comments" on Reddit is tricky due to infinite scroll + dynamic loading buttons
    // We look for common patterns
    const redditMore = document.querySelectorAll('button, shreddit-async-loader');
    redditMore.forEach(btn => {
        if (btn.innerText && btn.innerText.toLowerCase().includes('more comments')) {
            try { btn.click(); } catch (e) { }
        }
    });

    // Also handle Reddit's infinite scroll automatically via the existing window.scrollBy
}
