import { fetchPublicBranding } from "@/lib/serverBranding";
import { resolveAppDisplayName } from "@/lib/branding";

export async function generateMetadata() {
  const { app_name } = await fetchPublicBranding();
  const name = resolveAppDisplayName(app_name);
  return {
    title: "Sign up",
    description: `Create your ${name} account to start trading stocks, options, and MCX.`,
  };
}

export default function SignupLayout({ children }) {
  return children;
}
