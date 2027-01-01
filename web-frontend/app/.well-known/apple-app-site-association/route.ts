/** Lets the iOS app use synkrave.com passkeys. Set APPLE_TEAM_ID. */
export const dynamic = "force-dynamic";

export function GET() {
  const team = process.env.APPLE_TEAM_ID?.trim();
  if (!team) return new Response("Not found", { status: 404 });
  return Response.json({ webcredentials: { apps: [`${team}.com.synkrave.app`] } });
}
