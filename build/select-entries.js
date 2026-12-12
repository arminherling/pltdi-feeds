import { Parser } from "htmlparser2";
import { utcDatetimeText } from "../web/js/format.js";

const entriesPerFeed = 5;
const previewCharacterLimit = 320;
const shortestPreviewLength = 20;
const longestDroppedTail = 20;

const blockTags = new Set([
    "br", "p", "div", "li", "tr", "td",
    "h1", "h2", "h3", "h4", "h5", "h6",
    "blockquote", "section", "article", "header",
    "footer", "ul", "ol", "table", "pre",
]);

function isSkippedTag(name) {
    return name === "script" || name === "style";
}

export function toPlainText(html) {
    const parts = [];
    let skippedTagDepth = 0;
    const parser = new Parser({
        onopentagname(name) {
            if (isSkippedTag(name)) {
                skippedTagDepth += 1;
            } else if (blockTags.has(name)) {
                parts.push(" ");
            }
        },
        onclosetag(name) {
            if (isSkippedTag(name)) {
                if (skippedTagDepth > 0) {
                    skippedTagDepth -= 1;
                }
            } else if (blockTags.has(name)) {
                parts.push(" ");
            }
        },
        ontext(text) {
            if (skippedTagDepth === 0) {
                parts.push(text);
            }
        },
    });
    parser.end(html);
    return parts.join("").replace(/\s+/g, " ").trim();
}

function cutWithEllipsis(characters, limit) {
    let cut = limit;
    const lowestCut = Math.max(limit - longestDroppedTail, Math.floor(limit / 2));
    for (let index = limit - 1; index >= lowestCut; index -= 1) {
        if (characters[index] === " ") {
            cut = index;
            break;
        }
    }
    return characters.slice(0, cut).join("").replace(/[ ,;:.\-]+$/, "") + "…";
}

export function formatPreview(text) {
    const joinedText = text.replace(/ ([,.;:!?])(?= |$)/g, "$1");
    const characters = Array.from(joinedText);
    if (characters.length < shortestPreviewLength) {
        return "";
    }
    if (characters.length <= previewCharacterLimit) {
        return joinedText;
    }
    return cutWithEllipsis(characters, previewCharacterLimit);
}

function previewOf(item) {
    let text = toPlainText(item.descriptionHtml);
    if (text === "") {
        text = toPlainText(item.contentHtml);
    }
    return formatPreview(text);
}

function newestFirst(first, second) {
    return second.publishedTime - first.publishedTime;
}

export function selectSiteEntries({ feeds, rawItemsByFeed, builtAt }) {
    const selectedEntries = [];
    feeds.forEach((feed, feedIndex) => {
        const feedEntries = rawItemsByFeed[feedIndex].map((item) => {
            let published = item.published;
            if (published === null) {
                published = builtAt;
            }
            return { item, source: feed.name, published, publishedTime: published.getTime() };
        });
        feedEntries.sort(newestFirst);
        selectedEntries.push(...feedEntries.slice(0, entriesPerFeed));
    });
    selectedEntries.sort(newestFirst);

    return selectedEntries.map((entry) => ({
        title: toPlainText(entry.item.title),
        link: entry.item.link,
        source: entry.source,
        published: utcDatetimeText(entry.published),
        preview: previewOf(entry.item),
        icon: "",
    }));
}
