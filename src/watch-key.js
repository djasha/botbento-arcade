const TOKEN = /^[0-9a-f]{32}$/;

export async function watchKey(token) {
  if (typeof token !== "string" || !TOKEN.test(token)) {
    throw new TypeError("Invalid race token");
  }
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode("botbento.watch.v1/" + token),
  );
  return Array.from(new Uint8Array(digest, 0, 16), b => b.toString(16).padStart(2, "0")).join("");
}
