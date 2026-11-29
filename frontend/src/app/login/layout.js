import { fetchPublicBranding } from "@/lib/serverBranding";
import { resolveAppDisplayName } from "@/lib/branding";

export async function generateMetadata() {
  const { app_name } = await fetchPublicBranding();
  const name = resolveAppDisplayName(app_name);
  return {
    title: "Login",
    description: `Log in to your ${name} trading account.`,
  };
}

export default function LoginLayout({ children }) {
  return children;
}
