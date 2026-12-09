import { gunzipSync } from "node:zlib";
import { DomUtils, parseDocument } from "htmlparser2";
import { toDate } from "../web/js/format.js";
import { parseWebUrl } from "./web-url.js";

function childText(element, childName) {
    const child = DomUtils.getElementsByTagName(childName, element.children, false, 1)[0];
    if (child === undefined) {
        return "";
    }
    return DomUtils.textContent(child).trim();
}

function atomLink(entryElement) {
    const links = DomUtils.getElementsByTagName("link", entryElement.children, false);
    const alternateLink = links.find((link) => link.attribs.rel === undefined || link.attribs.rel === "alternate");
    if (alternateLink === undefined || alternateLink.attribs.href === undefined) {
        return "";
    }
    return alternateLink.attribs.href.trim();
}

function readAtomEntry(entryElement) {
    let dateText = childText(entryElement, "published");
    if (dateText === "") {
        dateText = childText(entryElement, "updated");
    }
    return {
        title: childText(entryElement, "title"),
        link: atomLink(entryElement),
        published: toDate(dateText),
    };
}

function readRssItem(itemElement) {
    let dateText = childText(itemElement, "pubDate");
    if (dateText === "") {
        dateText = childText(itemElement, "dc:date");
    }
    return {
        title: childText(itemElement, "title"),
        link: childText(itemElement, "link"),
        published: toDate(dateText),
    };
}

export function parseFeedText(text) {
    const document = parseDocument(text, { xmlMode: true });
    const rootElement = document.children.find((node) => node.type === "tag");
    if (rootElement === undefined) {
        throw new Error("not a valid feed");
    }

    let items = [];
    if (rootElement.name === "feed") {
        items = DomUtils.getElementsByTagName("entry", rootElement, true).map(readAtomEntry);
    } else if (rootElement.name === "rss" || rootElement.name === "rdf:RDF") {
        items = DomUtils.getElementsByTagName("item", rootElement, true).map(readRssItem);
    } else {
        throw new Error("not a valid feed");
    }
    return items.filter((item) => parseWebUrl(item.link) !== null);
}

export function parseFeedBody(body) {
    let text = "";
    if (body[0] === 0x1f && body[1] === 0x8b) {
        text = gunzipSync(body).toString("utf8");
    } else {
        text = body.toString("utf8");
    }
    return parseFeedText(text);
}
