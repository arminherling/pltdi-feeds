import { readFile } from "node:fs/promises";
import { canonicalLink, parseWebUrl } from "./web-url.js";

function isText(value) {
    return typeof value === "string" && value.trim() !== "";
}

export async function readFeedList(path) {
    const text = await readFile(path, "utf8");
    let feeds;
    try {
        feeds = JSON.parse(text);
    } catch (error) {
        throw new Error(`${path} is not valid JSON: ${error.message}`);
    }
    if (!Array.isArray(feeds) || feeds.length === 0) {
        throw new Error(`${path} has no feeds, it must be an JSON array of { "name", "url" }`);
    }

    const feedNamesByUrlKey = new Map();
    for (const [index, feed] of feeds.entries()) {
        if (typeof feed !== "object" || feed === null || !isText(feed.name)) {
            throw new Error(`${path}: the feed at position ${index + 1} has no name`);
        }
        if (!isText(feed.url)) {
            throw new Error(`${path}: the feed "${feed.name}" has no url`);
        }
        if (parseWebUrl(feed.url) === null) {
            throw new Error(`${path}: the url of the feed "${feed.name}" is not an http or https address`);
        }
        const urlKey = canonicalLink(feed.url);
        const otherFeedName = feedNamesByUrlKey.get(urlKey);
        if (otherFeedName !== undefined) {
            throw new Error(`${path}: the feeds "${otherFeedName}" and "${feed.name}" have the same url`);
        }
        feedNamesByUrlKey.set(urlKey, feed.name);
    }
    return feeds;
}
