import { absoluteTime, relativeTime } from "./format.js";

export function updateAges(timeElements, now = new Date()) {
    for (const timeElement of timeElements) {
        timeElement.textContent = relativeTime(timeElement.dateTime, now);
        timeElement.title = absoluteTime(timeElement.dateTime);
    }
}

export function updateAgesIn(root) {
    updateAges(root.querySelectorAll(".entry-age, .site-age"));
}

if (typeof document !== "undefined") {
    updateAgesIn(document);
}
