import { getAuth } from "@/lib/auth/server";

type Ctx = { params: Promise<{ path: string[] }> };

export async function GET(request: Request, ctx: Ctx) {
  return getAuth().handler().GET(request, ctx);
}
export async function POST(request: Request, ctx: Ctx) {
  return getAuth().handler().POST(request, ctx);
}
export async function PUT(request: Request, ctx: Ctx) {
  return getAuth().handler().PUT(request, ctx);
}
export async function PATCH(request: Request, ctx: Ctx) {
  return getAuth().handler().PATCH(request, ctx);
}
export async function DELETE(request: Request, ctx: Ctx) {
  return getAuth().handler().DELETE(request, ctx);
}
