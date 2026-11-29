import LegalPageLayout from "@/components/homie/LegalPageLayout";
import { resolveAppDisplayName } from "@/lib/branding";
import { fetchPublicBranding } from "@/lib/serverBranding";

export async function generateMetadata() {
  return {
    title: "Terms & Conditions",
    description: "Terms and conditions for using the trading platform.",
  };
}

export default async function TermsPage() {
  const { app_name } = await fetchPublicBranding();
  const site = resolveAppDisplayName(app_name);

  return (
    <LegalPageLayout title="Terms & Conditions">
      <section>
        <h2 className="legal-h2">Terms and Conditions</h2>
        <p>
          Welcome to {site}, your online trading platform. By accessing and using our services, you agree to the
          following terms and conditions. Please read this document carefully before you begin trading.
        </p>
        <p className="mt-4">
          {site} is committed to providing a fair, transparent, and secure trading environment. Certain practices are
          strictly prohibited. Violations may result in suspension or termination of your account, loss of funds, or
          legal action where applicable. We may update these terms at any time; continued use of the platform constitutes
          acceptance of the updated terms.
        </p>
      </section>

      <section>
        <h2 className="legal-h2">Account & eligibility</h2>
        <p>
          You must complete KYC verification and provide accurate information. You are responsible for maintaining the
          confidentiality of your login credentials and for all activity under your account.
        </p>
      </section>

      <section>
        <h2 className="legal-h2">Trading & risk</h2>
        <p>
          Trading in stocks, derivatives, commodities, crypto, forex, and international markets involves substantial risk.
          Past performance is not indicative of future results. Only trade with funds you can afford to lose.
        </p>
      </section>

      <section>
        <h2 className="legal-h2">Contact</h2>
        <p>
          For questions about these terms, contact support through the in-app chat or the contact details provided on the
          platform.
        </p>
      </section>
    </LegalPageLayout>
  );
}
