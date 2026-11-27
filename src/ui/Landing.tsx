import { AppDisc, CheckIcon } from './icons';

/** The landing page below the voice stage (design/website/02-landing-page.png). */
export default function Landing({ onTry, onSettings }: { onTry: () => void; onSettings: () => void }) {
  return (
    <>
      <section className="section" id="how">
        <h2 className="display">Three steps. No typing.</h2>
        <p className="sub-hi">तीन कदम, बिना टाइप किए।</p>
        <div className="grid3">
          <article className="card">
            <span className="mini-switch" aria-hidden="true">ON<span /></span>
            <h3>1 · Switch on</h3>
            <p>One switch under the mic. DriveSafe asks “बताइए, क्या करना है?” and listens.</p>
          </article>
          <article className="card">
            <span className="mini-orb" aria-hidden="true" />
            <h3>2 · Say it</h3>
            <p>“Take me to Shivajinagar.” Your words appear on screen as you speak, in Hindi, English or both.</p>
          </article>
          <article className="card">
            <span className="mini-tick" aria-hidden="true"><CheckIcon size={18} /></span>
            <h3>3 · Say हाँ</h3>
            <p>DriveSafe checks “शिवाजीनगर चलें?” and on हाँ opens Google Maps with a bike route.</p>
          </article>
        </div>
      </section>

      <section className="section">
        <h2 className="display">Opens the apps you already use</h2>
        <div className="grid4">
          <div className="app-item"><AppDisc kind="maps" size={52} /><div><h3>Maps</h3><p>Turn-by-turn starts by itself.</p></div></div>
          <div className="app-item"><AppDisc kind="call" size={52} /><div><h3>Call</h3><p>“Ramesh को कॉल करूँ?” On your हाँ the app calls. (Website: the dialer opens.)</p></div></div>
          <div className="app-item"><AppDisc kind="telegram" size={52} /><div><h3>Messages</h3><p>On your हाँ the app sends it as SMS. Or Telegram opens with it typed.</p></div></div>
          <div className="app-item"><AppDisc kind="delivery" size={52} /><div><h3>Delivery app</h3><p>Your partner app, one sentence away. (Coming in v3.)</p></div></div>
        </div>
      </section>

      <section className="section">
        <div className="dark-band">
          <div>
            <h2 className="display light">The mic follows you</h2>
            <p>Leave DriveSafe and a small island stays at the top of Maps, Telegram or a call. Tap it, or say
              “Hey DriveSafe”, from any app. Switch DriveSafe off and it disappears. (Android app)</p>
          </div>
          <div className="island-demo" aria-hidden="true">
            <div className="island small"><span className="mini-orb sm" /> DriveSafe ON <span className="dot dot-on" /></div>
            <div className="island wide"><span className="mini-orb" />
              <div><small>सुन रहा हूँ · Listening</small><br /><b>Call the customer…</b></div><span className="bars">|||</span></div>
          </div>
        </div>
      </section>

      <section className="section" id="safety">
        <h2 className="display">Safety promises</h2>
        <div className="grid3 promises">
          <div className="card"><b>Never calls or sends without your हाँ.</b> Every call and message asks first.</div>
          <div className="card"><b>Never acts when unsure.</b> It asks you to say it again.</div>
          <div className="card"><b>One short sentence per reply.</b> Eight words or fewer.</div>
          <div className="card"><b>Only yes or no while moving.</b> At most two follow-up questions.</div>
          <div className="card"><b>Honest about limits.</b> It opens other apps; it never controls them.</div>
          <div className="card"><b>Private.</b> No audio stored; transcripts and keys never logged.</div>
        </div>
      </section>

      <section className="section" id="roadmap">
        <h2 className="display">Roadmap</h2>
        <div className="grid3">
          <article className="card road now"><span className="tag tag-now">v1 · now</span><h3>Voice navigation</h3>
            <p>Say a place, say हाँ, Maps opens. Nearby search, traffic, stops on the way. Website and Android app.</p></article>
          <article className="card road now"><span className="tag tag-now">v2 · now</span><h3>Calls and messages</h3>
            <p>“कस्टमर को कॉल करो”, “कस्टमर को बोलो 5 मिनट में आ रहा हूँ”: asks once, then calls or sends.</p></article>
          <article className="card road"><span className="tag">v3 · finale</span><h3>Work apps and focus</h3>
            <p>“Open my delivery app”, real order details, do-not-disturb while driving.</p></article>
        </div>
      </section>

      <section className="section">
        <div className="cta">
          <div>
            <h2 className="display light">Take it on the road</h2>
            <p>Get the Android app for the floating mic, or try it right here.</p>
          </div>
          <div className="cta-btns">
            <a className="btn-white" href="https://github.com/Krishna101211/Drive-safe/releases" target="_blank" rel="noopener noreferrer">Download APK</a>
            <button type="button" className="btn-ghost" onClick={onTry}>Try in browser</button>
          </div>
        </div>
      </section>

      <footer className="footer">
        <span>DriveSafe prototype · Use only when parked or with a mounted phone.</span>
        <span className="footer-links">
          <button type="button" className="link" onClick={onSettings}>Settings</button>
          <a href="/api/docs" target="_blank" rel="noopener noreferrer">API</a>
          <a href="https://github.com/Krishna101211/Drive-safe" target="_blank" rel="noopener noreferrer">Source on GitHub</a>
        </span>
      </footer>
    </>
  );
}
