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

// content type="xhtml" holds one div element, not escaped text
// the inner markup of the div comes from the feed text at the source positions of the parser
function atomContentHtml(entryElement, feedText) {
    const contentElement = DomUtils.getElementsByTagName("content", entryElement.children, false, 1)[0];
    if (contentElement === undefined) {
        return "";
    }
    if (contentElement.attribs.type !== "xhtml") {
        return DomUtils.textContent(contentElement).trim();
    }

    const wrapperElement = contentElement.children.find((node) => node.type === "tag");
    if (wrapperElement === undefined || wrapperElement.children.length === 0) {
        return "";
    }

    const firstInnerNode = wrapperElement.children[0];
    const lastInnerNode = wrapperElement.children[wrapperElement.children.length - 1];
    return feedText.slice(firstInnerNode.startIndex, lastInnerNode.endIndex + 1).trim();
}

function readAtomEntry(entryElement, feedText) {
    let dateText = childText(entryElement, "published");
    if (dateText === "") {
        dateText = childText(entryElement, "updated");
    }
    return {
        title: childText(entryElement, "title"),
        link: atomLink(entryElement),
        guid: childText(entryElement, "id"),
        published: toDate(dateText),
        descriptionHtml: childText(entryElement, "summary"),
        contentHtml: atomContentHtml(entryElement, feedText),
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
        guid: childText(itemElement, "guid"),
        published: toDate(dateText),
        descriptionHtml: childText(itemElement, "description"),
        contentHtml: childText(itemElement, "content:encoded"),
    };
}

function siteLinkOf(rootElement) {
    let link = "";
    if (rootElement.name === "feed") {
        link = atomLink(rootElement);
    } else {
        const channelElement = DomUtils.getElementsByTagName("channel", rootElement.children, false, 1)[0];
        if (channelElement !== undefined) {
            link = childText(channelElement, "link");
        }
    }
    if (parseWebUrl(link) === null) {
        return null;
    }
    return link;
}

function readFeed(text) {
    const document = parseDocument(text, { xmlMode: true, withStartIndices: true, withEndIndices: true });
    const rootElement = document.children.find((node) => node.type === "tag");
    if (rootElement === undefined) {
        throw new Error("not a valid feed");
    }

    let items = [];
    if (rootElement.name === "feed") {
        items = DomUtils.getElementsByTagName("entry", rootElement, true).map((entryElement) => readAtomEntry(entryElement, text));
    } else if (rootElement.name === "rss" || rootElement.name === "rdf:RDF") {
        items = DomUtils.getElementsByTagName("item", rootElement, true).map(readRssItem);
    } else {
        throw new Error("not a valid feed");
    }
    return { siteLink: siteLinkOf(rootElement), items: items.filter((item) => parseWebUrl(item.link) !== null) };
}

export function parseFeedText(text) {
    return readFeed(text).items;
}

export function parseFeedBody(body) {
    let text = "";
    if (body[0] === 0x1f && body[1] === 0x8b) {
        text = gunzipSync(body).toString("utf8");
    } else {
        text = body.toString("utf8");
    }
    return readFeed(text);
}
