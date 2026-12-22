import { AddSentence, useAddSentence } from "@/components/homepage/add-sentence";
import { FramedScreen } from "@/components/homepage/framed-screen";
import { StartActions } from "@/components/homepage/kit";
import "./hero.css";

export function Hero() {
  const sentence = useAddSentence();

  return (
    <section aria-labelledby="hero-title" className="hero">
      <div aria-hidden className="hero-scene" />
      <div className="home-frame">
        <h1 id="hero-title" className="hero-title hero-rise text-balance">
          A modern collection manager.
        </h1>
        <p className="hero-line hero-rise">Collection, orders, analytics and expenses.</p>
        <StartActions className="hero-actions hero-rise justify-center" />
        <div className="hero-slab">
          <AddSentence state={sentence} className="hero-slab-sentence" />
          <div className="home-window hero-slab-window">
            <FramedScreen name="dashboard" className="hero-screen" />
          </div>
        </div>
      </div>
    </section>
  );
}
