import { resourceMetadata, siteOrigin } from "@/lib/agent-oauth";

export const GET = async (req: Request) => Response.json(resourceMetadata(siteOrigin(req)), { headers: { "access-control-allow-origin": "*" } });
