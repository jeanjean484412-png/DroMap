import Link from "next/link";
import { Plus_Jakarta_Sans } from "next/font/google";
import { DromapBetaNotice } from "./beta-notice";
import { DromapHomeAccountActions, DromapHomeClosingActions, DromapHomeSession } from "./home-account-actions";
import { DromapBrandBlock } from "./dromap-brand";
import { DromapHomeShareButton } from "./home-share-button";
import { DromapHomeSpotlightNav } from "./home-spotlight-nav";
import { HomeMapGallery } from "./home-map-galleries";
import { HomeMapStory } from "./home-map-story";
import { getDromapSiteUrl } from "@/lib/dromap/site-url";
import styles from "./home-page.module.css";

const homeFont = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-home",
  display: "swap",
});

function CreateMapLink() {
  return (
    <Link className={`${styles.button} ${styles.shineButton}`} href="/projects/new">
      Commencer ma carte <span aria-hidden="true">↗</span>
    </Link>
  );
}

export function DromapHomePage() {
  return (
    <DromapHomeSession>
      <main className={`${homeFont.variable} ${styles.home}`}>
        <header className={`${styles.wrap} ${styles.header}`}>
          <Link href="/accueil" aria-label="Accueil DroMap" aria-current="page" className={styles.headerBrand}>
            <DromapBrandBlock markClassName="h-12 w-auto sm:h-14" titleClassName="text-2xl font-semibold tracking-tight text-[#1c4355]" subtitle={null} />
          </Link>
          <DromapHomeSpotlightNav>
            <DromapHomeShareButton url={`${getDromapSiteUrl()}/accueil`} />
            <DromapHomeAccountActions />
          </DromapHomeSpotlightNav>
        </header>

        <section className={`${styles.wrap} ${styles.hero}`}>
          <h1>Éditez une carte et<br /> sa légende en ligne.</h1>
          <div className={styles.intro}>
            <p>DroMap est un éditeur de carte avec une prise en main simple, adapté aux étudiants, aux enseignants et à bien d’autres profils ayant besoin de réaliser des cartes et leur légende rapidement avec une qualité de rendu professionnel.</p>
            <div className={styles.actions}>
              <CreateMapLink />
              <Link className={styles.textLink} href="/library">Explorer les cartes</Link>
            </div>
          </div>
        </section>

        <HomeMapGallery />

        <div className={styles.wrap}>
          <HomeMapStory />
          <section className={styles.closing}>
            <h2>À vos ateliers<br /> de cartographie !</h2>
            <div>
              <CreateMapLink />
              <DromapHomeClosingActions />
            </div>
          </section>
          <DromapBetaNotice />
          <footer className={styles.footer}>
            <DromapBrandBlock markClassName="h-10 w-auto" titleClassName="text-xl font-semibold tracking-tight text-[#1c4355]" subtitle={null} />
            <nav aria-label="Informations">
              <Link href="/pricing">Formules</Link>
              <Link href="/confidentialite">Confidentialité</Link>
              <Link href="/conditions-generales">Conditions générales</Link>
              <Link href="/credits">Crédits</Link>
              <a href="mailto:contact@dromap.fr">Contact</a>
            </nav>
          </footer>
        </div>
      </main>
    </DromapHomeSession>
  );
}
