export function siteHomeUrl(link) {
    const url = new URL(link);
    return `${url.protocol}//${url.host}/`;
}

// the parsed URL, or null if the text is not an http or https address
export function parseWebUrl(text) {
    const url = URL.parse(text);
    if (url === null) {
        return null;
    }
    if (url.protocol !== "http:" && url.protocol !== "https:") {
        return null;
    }
    return url;
}

export function canonicalLink(link) {
    const url = new URL(link);
    let host = url.hostname.replace(/\.$/, "").replace(/^www\./, "");
    if (url.port !== "") {
        host = `${host}:${url.port}`;
    }
    return host + url.pathname.replace(/\/+$/, "") + url.search;
}
