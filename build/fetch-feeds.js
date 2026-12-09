function failureReason(error) {
    let innermostError = error;
    while (innermostError.cause instanceof Error) {
        innermostError = innermostError.cause;
    }
    if (innermostError.code !== undefined) {
        return innermostError.code;
    }
    return innermostError.message;
}

export async function fetchFeed(feed) {
    let response;
    try {
        response = await fetch(feed.url);
    } catch (error) {
        return { feed, status: "failed", reason: failureReason(error) };
    }
    if (!response.ok) {
        await response.body?.cancel();
        return { feed, status: "failed", reason: `HTTP ${response.status}` };
    }
    const body = Buffer.from(await response.arrayBuffer());
    return { feed, status: "ok", body };
}
