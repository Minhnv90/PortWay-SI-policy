import { proxyPortwayWorker } from "@/lib/portway/worker-proxy";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export function GET(request: Request) {
  return proxyPortwayWorker(request);
}

export function POST(request: Request) {
  return proxyPortwayWorker(request);
}

export function PATCH(request: Request) {
  return proxyPortwayWorker(request);
}
