import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { renderEntry } from "../web/js/entry-markup.js";

const siteName = "PLTDI Feeds";

// 2026-12-09T14:01:12Z, without milliseconds
function datetimeAttributeText(date) {
    return date.toISOString().slice(0, 19) + "Z";
}

// 2026-12-09 14:01 UTC
function formatBuildTime(date) {
    const isoText = date.toISOString();
    return `${isoText.slice(0, 10)} ${isoText.slice(11, 16)} UTC`;
}

function renderIndexPage({ entries, builtAt }) {
    let listMarkup = "";
    if (entries.length === 0) {
        listMarkup = "<p>No entries yet.</p>";
    } else {
        const entryMarkup = entries.map((entry, index) => renderEntry(entry, index + 1));
        listMarkup = `<ol>\n${entryMarkup.join("\n")}\n</ol>`;
    }

    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${siteName}</title>
</head>
<body>
<header>
<a href="index.html">${siteName}</a>
</header>
<main>
${listMarkup}
</main>
<footer>
<p>Built <time datetime="${datetimeAttributeText(builtAt)}">${formatBuildTime(builtAt)}</time>.</p>
</footer>
</body>
</html>
`;
}

export async function writeSitePages({ entries, builtAt, outputDirectory }) {
    await mkdir(outputDirectory, { recursive: true });
    await writeFile(join(outputDirectory, "index.html"), renderIndexPage({ entries, builtAt }), "utf8");
}
