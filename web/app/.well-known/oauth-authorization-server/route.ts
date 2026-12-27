import { serverMetadata, siteOrigin } from "@/lib/agent-oauth";

export const GET = async (req: Request) => Response.json(serverMetadata(siteOrigin(req)), { headers: { "access-control-allow-origin": "*" } });
