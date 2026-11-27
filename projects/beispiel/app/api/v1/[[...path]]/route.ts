import { createRestHandler } from "@einsdrei/cms";
import { cms } from "../../../../src/cms";

const handler = createRestHandler(cms, {
  onError: (error) => {
    process.stderr.write(`[API] ${error instanceof Error ? (error.stack ?? error.message) : String(error)}\n`);
  },
});

export { handler as GET, handler as POST, handler as PATCH, handler as DELETE };
