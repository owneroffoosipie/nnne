import LegalPageLayout from "@/components/homie/LegalPageLayout";
import { resolveAppDisplayName } from "@/lib/branding";
import { fetchPublicBranding } from "@/lib/serverBranding";

export async function generateMetadata() {
  return {
    title: "Privacy Policy",
    description: "How we collect, use, and protect your personal information.",
  };
}

export default async function PrivacyPage() {
  const { app_name } = await fetchPublicBranding();
  const site = resolveAppDisplayName(app_name);

  return (
    <LegalPageLayout
      title="Privacy Policy"
      intro={`${site} respects your right to privacy. This policy explains how we collect, use, and protect personal information when you use our website, mobile applications, and trading services.`}
    >
      <section>
        <h2 className="legal-h2">Information we collect</h2>
        <p>
          We collect information you provide during registration and KYC, including name, contact details, identity
          documents, and bank or payment information required for wallet operations.
        </p>
      </section>

      <section>
        <h2 className="legal-h2">How we use information</h2>
        <p>
          We use your data to operate the platform, process trades and wallet transactions, comply with regulations,
          prevent fraud, and improve our services. We do not sell your personal information to third parties.
        </p>
      </section>

      <section>
        <h2 className="legal-h2">Data security</h2>
        <p>
          We apply industry-standard safeguards to protect your data. No method of transmission over the internet is
          completely secure; please use strong passwords and enable available security features such as MPIN where offered.
        </p>
      </section>

      <section>
        <h2 className="legal-h2">Your rights</h2>
        <p>
          You may request access to or correction of your personal data by contacting support. You may also request
          account closure subject to regulatory and settlement obligations.
        </p>
      </section>

      <section>
        <h2 className="legal-h2">Contact</h2>
        <p>
          For privacy-related questions, contact us through the support channels listed on the platform.
        </p>
      </section>
    </LegalPageLayout>
  );
}
