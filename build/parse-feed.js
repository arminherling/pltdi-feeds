import { DomUtils, parseDocument } from "htmlparser2";

function childText(element, childName) {
    const child = DomUtils.getElementsByTagName(childName, element.children, false, 1)[0];
    if (child === undefined) {
        return "";
    }
    return DomUtils.textContent(child).trim();
}

function isWebLink(link) {
    const url = URL.parse(link);
    if (url === null) {
        return false;
    }
    return url.protocol === "http:" || url.protocol === "https:";
}

export function parseFeedText(text) {
    const document = parseDocument(text, { xmlMode: true });
    const items = [];
    for (const itemElement of DomUtils.getElementsByTagName("item", document, true)) {
        const item = {
            title: childText(itemElement, "title"),
            link: childText(itemElement, "link"),
        };
        if (isWebLink(item.link)) {
            items.push(item);
        }
    }
    return items;
}
