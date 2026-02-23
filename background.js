const BACKEND_URL = "http://localhost:8000";

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    console.log("Background received:", message);

    if (message.type === "TAILOR_REQUEST") {
        // Call the backend API
        fetch(`${BACKEND_URL}/tailor`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                jobUrl: message.jobUrl,
                questions: message.questions || []
            })
        })
            .then(res => res.json())
            .then(data => {
                console.log("Backend response:", data);
                sendResponse(data);
            })
            .catch(err => {
                console.error("Backend error:", err);
                // Fallback to empty response
                sendResponse({
                    profile: {},
                    customAnswers: {}
                });
            });

        // Return true to indicate async response
        return true;
    }
});
