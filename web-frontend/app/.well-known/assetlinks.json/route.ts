/** Lets the Android app use synkrave.com passkeys. Set ANDROID_CERT_SHA256 (comma separated). */
export const dynamic = "force-dynamic";

export function GET() {
  const prints = (process.env.ANDROID_CERT_SHA256 ?? "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
  if (prints.length === 0) return new Response("Not found", { status: 404 });
  return Response.json([
    {
      relation: ["delegate_permission/common.get_login_creds", "delegate_permission/common.handle_all_urls"],
      target: { namespace: "android_app", package_name: "com.synkrave.app", sha256_cert_fingerprints: prints },
    },
  ]);
}
