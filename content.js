let replies = {};
let pinned = [];

function safeParse(key, fallback) {
    try {
        const raw = localStorage.getItem(key);
        return raw ? JSON.parse(raw) : fallback;
    } catch {
        return fallback;
    }
}

function loadPersistedData() {
    return new Promise((resolve) => {
        const fallbackReplies = safeParse("replies", {});
        const fallbackPinned = safeParse("pinned", []);

        if (!chrome || !chrome.storage || !chrome.storage.local) {
            replies = fallbackReplies;
            pinned = fallbackPinned;
            resolve();
            return;
        }

        chrome.storage.local.get(["replies", "pinned"], (result) => {
            const storedReplies = result && result.replies && typeof result.replies === "object" ? result.replies : fallbackReplies;
            const storedPinned = Array.isArray(result && result.pinned) ? result.pinned : fallbackPinned;

            replies = storedReplies;
            pinned = storedPinned;

            try {
                localStorage.setItem("replies", JSON.stringify(replies));
                localStorage.setItem("pinned", JSON.stringify(pinned));
            } catch { }

            resolve();
        });
    });
}

function saveAll() {
    try {
        localStorage.setItem("replies", JSON.stringify(replies));
        localStorage.setItem("pinned", JSON.stringify(pinned));
    } catch { }

    if (chrome && chrome.storage && chrome.storage.local) {
        chrome.storage.local.set({ replies, pinned }, () => { });
    }
}

function init() {
    if (document.getElementById("crm-sidebar")) return;

    const toggle = document.createElement("div");
    toggle.id = "crm-toggle";
    toggle.innerText = "💬";

    const sidebar = document.createElement("div");
    sidebar.id = "crm-sidebar";

    sidebar.innerHTML = `
        <div class="crm-header" id="crm-header">
            <span>Quick Replies</span>
            <button id="closeSidebar">✖</button>
        </div>

        <div class="crm-controls">
            <input type="text" id="searchBox" placeholder="Search replies..." />

            <div class="add-box">
                <input id="newKey" placeholder="Reply name" />
                <textarea id="newValue" placeholder="Reply text (Ctrl+Enter)"></textarea>
                <button id="addReplyBtn">Add Reply</button>
            </div>

            <div class="crm-actions">
                <button id="exportRepliesBtn" class="secondary-btn">Export</button>
                <button id="importRepliesBtn" class="secondary-btn">Import</button>
                <input type="file" id="importRepliesInput" accept="application/json" hidden />
            </div>
        </div>

        <div id="replies" class="crm-replies"></div>
    `;

    document.body.appendChild(toggle);
    document.body.appendChild(sidebar);

    const container = document.getElementById("replies");
    const searchBox = document.getElementById("searchBox");
    const newKey = document.getElementById("newKey");
    const newValue = document.getElementById("newValue");
    const addReplyBtn = document.getElementById("addReplyBtn");
    const exportBtn = document.getElementById("exportRepliesBtn");
    const importBtn = document.getElementById("importRepliesBtn");
    const importInput = document.getElementById("importRepliesInput");

    toggle.onclick = () => sidebar.classList.toggle("open");
    document.getElementById("closeSidebar").onclick = () => sidebar.classList.remove("open");

    function exportReplies() {
        const data = { replies, pinned };
        const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `crm-replies-${Date.now()}.json`;
        a.click();
        URL.revokeObjectURL(url);
    }

    async function importReplies(file) {
        if (!file) return;

        try {
            const text = await file.text();
            const data = JSON.parse(text);

            const nextReplies = data && typeof data === "object" && data.replies && typeof data.replies === "object" ? data.replies : {};
            const nextPinned = Array.isArray(data && data.pinned) ? data.pinned.filter(item => nextReplies[item]) : [];

            replies = nextReplies;
            pinned = nextPinned;
            saveAll();
            render(searchBox.value);
            alert("Replies imported successfully.");
        } catch {
            alert("Invalid backup file. Please choose a valid CRM replies JSON file.");
        }
    }

    exportBtn.onclick = exportReplies;
    importBtn.onclick = () => importInput.click();
    importInput.onchange = (event) => {
        const file = event.target.files && event.target.files[0];
        if (file) importReplies(file);
        importInput.value = "";
    };

    document.addEventListener("keydown", (e) => {
        if (e.key === "Escape") sidebar.classList.remove("open");
    });

    function highlight(text, query) {
        if (!query) return text;
        const regex = new RegExp(`(${query})`, "gi");
        return text.replace(regex, `<mark>$1</mark>`);
    }

    function render(filter = "") {
        container.innerHTML = "";

        let keys = Object.keys(replies).filter(k =>
            k.toLowerCase().includes(filter.toLowerCase())
        );

        keys.sort((a, b) => {
            const ap = pinned.includes(a) ? -1 : 0;
            const bp = pinned.includes(b) ? -1 : 0;
            return ap - bp;
        });

        if (!keys.length) {
            container.innerHTML = `<div class="empty">No replies</div>`;
            return;
        }

        const fragment = document.createDocumentFragment();

        keys.forEach(key => {
            const row = document.createElement("div");
            row.className = "reply-row";

            const btn = document.createElement("button");
            btn.className = "reply-btn";
            btn.innerHTML = highlight(key, filter);

            btn.onclick = () => send(replies[key]);

            const pin = document.createElement("button");
            pin.className = "icon-btn";
            pin.innerText = pinned.includes(key) ? "📌" : "📍";
            pin.onclick = () => {
                if (pinned.includes(key)) {
                    pinned = pinned.filter(p => p !== key);
                } else {
                    pinned.push(key);
                }
                saveAll();
                render(searchBox.value);
            };

            const editValue = document.createElement("button");
            editValue.className = "icon-btn";
            editValue.innerText = "✏️";
            editValue.onclick = () => {
                const newText = prompt("Edit reply:", replies[key]);
                if (!newText) return;
                replies[key] = newText;
                saveAll();
                render(searchBox.value);
            };

            const editKey = document.createElement("button");
            editKey.className = "icon-btn";
            editKey.innerText = "📝";
            editKey.onclick = () => {
                const newKey = prompt("Rename key:", key);
                if (!newKey || replies[newKey]) return;

                replies[newKey] = replies[key];
                delete replies[key];

                pinned = pinned.map(p => p === key ? newKey : p);

                saveAll();
                render(searchBox.value);
            };

            row.appendChild(btn);
            row.appendChild(pin);
            row.appendChild(editValue);
            row.appendChild(editKey);

            fragment.appendChild(row);
        });

        container.appendChild(fragment);
    }

    render();

    // ✅ NEW: detect input dynamically
    function getChatInput() {
        const editable = document.querySelectorAll('[contenteditable="true"]');
        if (editable.length) return editable[editable.length - 1];

        return document.querySelector("textarea");
    }

    // ✅ FIXED SEND FUNCTION
    function send(text) {
        const input = getChatInput();

        if (!input) {
            alert("Chat input not found!");
            return;
        }

        input.focus();

        // لو contenteditable
        if (input.getAttribute("contenteditable") === "true") {
            input.innerHTML = "";
            input.innerText = text;

            input.dispatchEvent(new Event("input", { bubbles: true }));

            setTimeout(() => {
                input.dispatchEvent(new KeyboardEvent("keydown", {
                    bubbles: true,
                    cancelable: true,
                    key: "Enter"
                }));
            }, 100);

        } else {
            // textarea fallback
            const nativeSetter = Object.getOwnPropertyDescriptor(
                window.HTMLTextAreaElement.prototype,
                "value"
            ).set;

            nativeSetter.call(input, text);

            input.dispatchEvent(new Event("input", { bubbles: true }));

            setTimeout(() => {
                input.dispatchEvent(new KeyboardEvent("keydown", {
                    bubbles: true,
                    key: "Enter"
                }));
            }, 100);
        }
    }

    // debounce search
    let timeout;
    searchBox.addEventListener("input", (e) => {
        clearTimeout(timeout);
        timeout = setTimeout(() => {
            render(e.target.value.trim());
        }, 200);
    });

    addReplyBtn.onclick = () => {
        const key = newKey.value.trim();
        const value = newValue.value.trim();

        if (!key || !value) return;

        replies[key] = value;
        saveAll();

        newKey.value = "";
        newValue.value = "";

        render(searchBox.value);
    };

    newValue.addEventListener("keydown", (e) => {
        if (e.key === "Enter" && e.ctrlKey) {
            addReplyBtn.click();
        }
    });
}

window.addEventListener("load", () => {
    loadPersistedData().then(init);
});
