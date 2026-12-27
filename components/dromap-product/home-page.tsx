import { getLocalization, type Language } from "@/lib/dromap/i18n/locale";
import Link from "next/link";
import { Plus_Jakarta_Sans } from "next/font/google";
import { DromapBetaNotice } from "./beta-notice";
import { DromapHomeAccountActions, DromapHomeClosingActions, DromapHomeSession } from "./home-account-actions";
import { DromapBrandBlock } from "./dromap-brand";
import { DromapHomeShareButton } from "./home-share-button";
import { DromapHomeSpotlightNav } from "./home-spotlight-nav";
import { HomeStepNav } from "./home-step-nav";
import { HomeMapGallery } from "./home-map-galleries";
import { HomeMapStory } from "./home-map-story";
import { getDromapSiteUrl } from "@/lib/dromap/site-url";
import styles from "./home-page.module.css";

const homeFont = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-home",
  display: "swap",
});

function CreateMapLink({ label }: { label: string }) {
  return (
    <Link className={`${styles.button} ${styles.shineButton}`} href="/projects/new">
      {label} <span aria-hidden="true">↗</span>
    </Link>
  );
}

export function DromapHomePage({ language }: { language: Language }) {
  const { home, nav } = getLocalization(language).messages;
  return (
    <DromapHomeSession>
      <main lang={language} className={`${homeFont.variable} ${styles.home}`}>
        <HomeStepNav />
        <header id="presentation" className={`${styles.wrap} ${styles.header}`}>
          <Link href={`/${language}`} aria-label={nav.home} aria-current="page" className={styles.headerBrand}>
            <DromapBrandBlock markClassName="h-12 w-auto sm:h-14" titleClassName="text-2xl font-semibold tracking-tight text-[#1c4355]" subtitle={null} />
          </Link>
          <DromapHomeSpotlightNav>
            <DromapHomeShareButton url={`${getDromapSiteUrl()}/${language}`} />
            <DromapHomeAccountActions />
          </DromapHomeSpotlightNav>
        </header>

        <section className={`${styles.wrap} ${styles.hero}`}>
          <h1>{home.title}<br /> {home.subtitle}</h1>
          <div className={styles.intro}>
            <p>{home.description}</p>
            <CreateMapLink label={home.create} />
          </div>
        </section>

        <HomeMapGallery />

        <div className={styles.wrap}>
          <HomeMapStory />
          <section id="creer-ma-carte" className={styles.closing}>
            <h2>{home.closing}<br /> {home.closingEnd}</h2>
            <div>
              <CreateMapLink label={home.create} />
              <DromapHomeClosingActions />
            </div>
          </section>
          <DromapBetaNotice />
          <footer className={styles.footer}>
            <DromapBrandBlock markClassName="h-10 w-auto" titleClassName="text-xl font-semibold tracking-tight text-[#1c4355]" subtitle={null} />
            <nav aria-label={home.info}>
              <Link href={`/${language}/pricing`}>{home.plans}</Link>
              <Link href={`/${language}/confidentialite`}>{nav.privacy}</Link>
              <Link href={`/${language}/conditions-generales`}>{home.terms}</Link>
              <Link href={`/${language}/credits`}>{nav.credits}</Link>
              <a href="mailto:contact@dromap.fr">Contact</a>
            </nav>
          </footer>
        </div>
      </main>
    </DromapHomeSession>
  );
}
