// Address of the server on Cloudflare. If it is empty, the start screen does not offer online games.
const SERVER = "https://rommee.romanumfrage.workers.dev";
export const server = () => globalThis.ROMMEE_SERVER ?? SERVER; // tests set their own
