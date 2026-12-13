import { handleChatRequest } from "../../lib/chatServer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = handleChatRequest;
