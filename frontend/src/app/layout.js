import { Geist, Geist_Mono, Syne } from "next/font/google";
import "./globals.css";
import { AppSettingsProvider } from "@/context/AppSettingsContext";
import { PWAInstallProvider } from "@/context/PWAInstallContext";
import { ThemeProvider } from "@/context/ThemeContext";
import DynamicFavicon from "@/components/DynamicFavicon";
import DynamicAppTitle from "@/components/DynamicAppTitle";
import { buildBrandingMetadata, fetchPublicBranding } from "@/lib/serverBranding";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const syne = Syne({
  variable: "--font-syne",
  subsets: ["latin"],
  weight: ["500", "600", "700", "800"],
});

export const viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  viewportFit: "cover",
  themeColor: "#F7F8FA",
  // Reduce accidental browser pull-to-refresh while interacting with charts.
  interactiveWidget: "resizes-content",
};

export async function generateMetadata() {
  const branding = await fetchPublicBranding();
  return buildBrandingMetadata(branding);
}

export default function RootLayout({ children }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{window.addEventListener('beforeinstallprompt',function(e){e.preventDefault();window.__deferredPWAInstall=e;});var p=location.pathname||'/';var landing=p==='/'||p==='';var t='';try{t=localStorage.getItem('app-theme')}catch(e){}var dark=!landing&&t==='dark';var c=dark?'#0F141C':'#F7F8FA';var root=document.documentElement;if(landing){root.setAttribute('data-force-light','1');root.classList.remove('dark');root.setAttribute('data-theme','light')}else{root.removeAttribute('data-force-light');if(dark){root.classList.add('dark');root.setAttribute('data-theme','dark')}else{root.classList.remove('dark');root.setAttribute('data-theme','light')}}root.style.colorScheme=dark?'dark':'light';root.style.backgroundColor=c;function setThemeColor(color,media){var sel=media?'meta[name="theme-color"][media="'+media+'"]':'meta[name="theme-color"]:not([media])';var m=document.querySelector(sel);if(!m){m=document.createElement('meta');m.setAttribute('name','theme-color');if(media)m.setAttribute('media',media);document.head.appendChild(m)}m.setAttribute('content',color)}setThemeColor(c);setThemeColor(c,'(prefers-color-scheme: light)');setThemeColor(c,'(prefers-color-scheme: dark)');var a=document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]');if(!a){a=document.createElement('meta');a.setAttribute('name','apple-mobile-web-app-status-bar-style');document.head.appendChild(a)}a.setAttribute('content',dark?'black-translucent':'default');document.addEventListener('DOMContentLoaded',function(){if(document.body)document.body.style.backgroundColor=c});}catch(e){}})();`,
          }}
        />
      </head>
      <body
        suppressHydrationWarning
        className={`${geistSans.variable} ${geistMono.variable} ${syne.variable} antialiased w-full min-w-0 overflow-x-hidden`}
      >
        <ThemeProvider>
          <AppSettingsProvider>
            <DynamicFavicon />
            <DynamicAppTitle />
            <PWAInstallProvider>{children}</PWAInstallProvider>
          </AppSettingsProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
