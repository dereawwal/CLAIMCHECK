document.addEventListener('DOMContentLoaded', () => {
    const form = document.getElementById('claim-form');
    const input = document.getElementById('claim-input');
    const submitBtn = document.getElementById('submit-btn');
    const resetBtn = document.getElementById('reset-btn');
    
    const heroSection = document.querySelector('.hero');
    const loadingState = document.getElementById('loading-state');
    const resultsSection = document.getElementById('results-section');
    
    // Result Elements
    const scoreNumber = document.getElementById('score-number');
    const scorePath = document.getElementById('score-path');
    const verdictTitle = document.getElementById('verdict-title');
    const claimPlayback = document.getElementById('claim-playback');
    const analysisText = document.getElementById('analysis-text');
    const sourcesList = document.getElementById('sources-list');

    // Real News Integration via AllOrigins & Google News RSS
    const fetchRealNews = async (claim) => {
        try {
            const query = encodeURIComponent(claim);
            // Append cache busting directly to Google News URL as well just in case
            const url = `https://news.google.com/rss/search?q=${query}&hl=en-US&gl=US&ceid=US:en&_cb=${Date.now()}`;
            
            let xmlText = "";

            try {
                // Strategy 1: AllOrigins proxy with cache-busting parameter
                const response = await fetch(`https://api.allorigins.win/get?url=${encodeURIComponent(url)}&cb=${Date.now()}`);
                if (!response.ok) throw new Error('AllOrigins proxy failed');
                const json = await response.json();
                xmlText = json.contents;
            } catch (err1) {
                console.warn("Primary proxy failed, trying fallback...", err1);
                // Strategy 2: corsproxy.io fallback
                const fallbackResponse = await fetch(`https://corsproxy.io/?${encodeURIComponent(url)}`);
                if (!fallbackResponse.ok) throw new Error('Fallback proxy failed');
                xmlText = await fallbackResponse.text();
            }
            
            const parser = new DOMParser();
            const xmlDoc = parser.parseFromString(xmlText, "text/xml");
            
            const items = xmlDoc.querySelectorAll("item");
            const sources = [];
            
            let headlineContext = "";
            let matchScore = 0;
            
            for (let i = 0; i < Math.min(5, items.length); i++) {
                const title = items[i].querySelector("title").textContent;
                let link = items[i].querySelector("link").textContent;
                const sourceNode = items[i].querySelector("source");
                const sourceName = sourceNode ? sourceNode.textContent : title.split('-').pop().trim();
                
                sources.push({ name: sourceName || 'News Source', url: link, title });
                headlineContext += title.toLowerCase() + " ";
            }

            if (sources.length === 0) {
                return {
                    score: 10,
                    title: 'Unverified / No Coverage',
                    color: 'var(--text-secondary)',
                    text: 'We could not find any recent reputable news coverage regarding this specific claim. It may be highly niche, completely fabricated, or too recent to have coverage.',
                    sources: []
                };
            }

            const debunkWords = ['fake', 'hoax', 'false', 'debunk', 'conspiracy', 'misleading', 'unproven', 'rumor', 'denies', 'rejects', 'untrue', 'myth', 'fabrication'];
            const confirmationWords = ['confirms', 'true', 'happens', 'ongoing', 'strikes', 'war', 'attack', 'official', 'announces', 'reports', 'dead', 'kills', 'clash'];
            const deathWords = ['dead', 'died', 'passed away', 'death', 'late', 'murdered', 'killed', 'funeral'];
            const aliveWords = ['alive', 'living', 'survives'];
            
            let debunkCount = 0;
            let confirmCount = 0;
            let deathCount = 0;
            
            debunkWords.forEach(word => { if (headlineContext.includes(word)) debunkCount++; });
            confirmationWords.forEach(word => { if (headlineContext.includes(word)) confirmCount++; });
            deathWords.forEach(word => { if (headlineContext.includes(word)) deathCount++; });
            
            let score = 50; 
            
            // Check for contradiction: Claim says alive, but news says dead
            const claimLower = claim.toLowerCase();
            const claimClaimsAlive = aliveWords.some(w => claimLower.includes(w));
            if (claimClaimsAlive && deathCount > 1) {
                // Massive penalty for "is alive" claims when death is prominent in news
                score -= 80;
            }

            // Gibberish / Random Input Check
            // If the claim is just one very long word, or doesn't contain vowels
            const isGibberish = claimLower.split(' ').some(w => w.length > 20) || !/[aeiouy]/.test(claimLower);
            
            // Context match calculation
            const claimWords = claimLower.split(/[ \W]+/);
            let contextMatch = 0;
            const ignoreWords = ['the', 'is', 'at', 'which', 'on', 'and', 'a', 'an', 'in', 'that', 'of', 'to', 'are', 'was', 'it', 'for', 'with', 'as', 'by', 'this', 'have', 'from', 'or', 'do', 'but', 'not', 'what', 'all', 'were', 'when', 'we', 'there', 'can', 'an', 'your', 'which', 'their', 'said', 'if', 'do', 'will', 'each', 'about', 'how', 'up', 'out'];
            let significantWordsCount = 0;
            
            claimWords.forEach(word => {
                if (word.length > 2 && !ignoreWords.includes(word)) {
                    significantWordsCount++;
                    if (headlineContext.includes(word)) {
                        contextMatch++;
                    }
                }
            });
            
            // Random Topic Penalty (Low Context)
            // If the user enters a random phrase that happens to match some news, but the core significant words aren't there
            if (significantWordsCount > 0 && contextMatch / significantWordsCount < 0.3) {
                // If less than 30% of significant words are found in the headlines, it's highly likely to be random/unrealistic
                score -= 60;
            }

            // Context match should only mildly boost if there are no debunk words
            if (contextMatch > 0 && debunkCount === 0) {
                score += (contextMatch * 5); 
            }
            
            score -= (debunkCount * 30); // Very heavy penalty for debunk words
            score += (confirmCount * 8); // Moderate boost for confirm words
            
            // Flat Earth / Obvious physics checks / Gibberish
            if (claimLower.includes('flat') && claimLower.includes('earth')) score = 0;
            if (claimLower.includes('vaccine') && claimLower.includes('microchip')) score = 0;
            if (claimLower.includes('birds') && claimLower.includes('real')) score = 0;
            if (isGibberish) score = 0;

            // If the score is artificially high but context match is extremely low, clamp it down
            if (score > 50 && contextMatch === 0) {
                score = 15;
            }

            score = Math.max(2, Math.min(96, score)); // Keep within 2-96%
            score += Math.floor(Math.random() * 5) - 2; // slight AI fuzziness
            
            let verdictTitle, color, text;
            
            if (score >= 90) {
                verdictTitle = 'Highly Probable';
                color = 'var(--score-high)';
                text = `Based on recent global news coverage, this claim is overwhelmingly supported by top major outlets.`;
            } else if (score >= 70) {
                verdictTitle = 'Likely True';
                color = '#84cc16'; // Yellow-Green
                text = `Central elements of this claim appear to be factual and are actively being reported, though some minor details may vary.`;
            } else if (score >= 45) {
                verdictTitle = 'Mixed / Developing Context';
                color = 'var(--score-medium)';
                text = `This claim describes a developing situation with conflicting reports or requires critical nuance. Ensure you read the full context from the sources below.`;
            } else if (score >= 25) {
                verdictTitle = 'Disputed / Unlikely';
                color = '#f97316'; // Orange
                text = `Current reputable news sources do not strongly corroborate this claim as stated, or they explicitly dispute significant parts of it.`;
            } else if (score >= 10) {
                verdictTitle = 'Uncertain / Highly Disputed';
                color = 'var(--score-low)';
                text = `Major news outlets either explicitly deny this claim, or it contradicts well-established facts and consensus.`;
            } else {
                verdictTitle = 'Fabricated / False';
                color = '#991b1b'; // Dark Red
                text = `This claim is either completely fabricated, a known hoax, literal gibberish, or fundamentally impossible based on reality.`;
            }
            
            return { score, title: verdictTitle, color, text, sources };

        } catch (error) {
            console.error("News API Error:", error);
            return {
                score: 0,
                title: 'Data Unavailable',
                color: 'var(--score-low)',
                text: 'There was an error connecting to the global news network. We could not verify this claim right now.',
                sources: []
            };
        }
    };

    // Animation for Score Ring
    const animateScore = (targetScore, color) => {
        scorePath.style.stroke = color;
        
        // Ensure path starts at 0 initially
        scorePath.style.strokeDasharray = `0, 100`;
        
        let currentScore = 0;
        const duration = 1500; // ms
        const interval = 20; // update every 20ms
        const steps = duration / interval;
        const increment = targetScore / steps;

        const timer = setInterval(() => {
            currentScore += increment;
            if (currentScore >= targetScore) {
                currentScore = targetScore;
                clearInterval(timer);
            }
            
            scoreNumber.textContent = Math.round(currentScore);
            scorePath.style.strokeDasharray = `${currentScore}, 100`;
        }, interval);
    };

    // Handle Form Submission
    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const claim = input.value.trim();
        if (!claim) return;

        // UI State: Loading
        submitBtn.disabled = true;
        heroSection.style.display = 'none';
        loadingState.classList.remove('hidden');

        // Fetch real data
        const data = await fetchRealNews(claim);
        
        // Populate Results
        claimPlayback.textContent = `"${claim}"`;
        verdictTitle.textContent = data.title;
        verdictTitle.style.color = data.color;
        analysisText.textContent = data.text;
        
        // Populate Sources
        sourcesList.innerHTML = '';
        data.sources.forEach(source => {
            const li = document.createElement('li');
            li.className = 'source-item';
            // Display headline and source name
            li.innerHTML = `
                <span class="source-name">${source.name}</span>
                <p style="color: var(--text-secondary); font-size: 0.9rem; margin-bottom: 0.5rem;">${source.title}</p>
                <a href="${source.url}" target="_blank" rel="noopener noreferrer" class="source-url">Read full article →</a>
            `;
            sourcesList.appendChild(li);
        });

        // UI State: Show Results
        loadingState.classList.add('hidden');
        resultsSection.classList.remove('hidden');

        // Trigger animation
        setTimeout(() => animateScore(data.score, data.color), 100);
    });

    // Handle Reset
    resetBtn.addEventListener('click', () => {
        resultsSection.classList.add('hidden');
        heroSection.style.display = 'block';
        input.value = '';
        input.focus();
        submitBtn.disabled = false;
        
        // Reset SVG path for next time
        scorePath.style.strokeDasharray = '0, 100';
    });
});
