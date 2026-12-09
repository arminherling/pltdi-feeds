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
