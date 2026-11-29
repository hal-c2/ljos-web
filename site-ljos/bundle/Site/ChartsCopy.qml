pragma Singleton
import Ljos.Core

// What the charts page (ChartsPage.qml) says in its own words. The
// numbers and what is said of them are the bench's (ChartsBuilt), not
// these.
Object {
    readonly property string title: t`Charts`
    readonly property string intro: t`Every chart in Ljos.Charts, running right on this page. Adjust a control to rewrite and run its code, or open the code, edit it, and run your changes.`
    readonly property string galleryHeading: t`Chart gallery`
    readonly property string galleryIntro: t`Each chart below is written in Ljós's own QML dialect and compiled in your browser. The Rust charting code runs as WebAssembly and draws into Ljós's display list, just as it does on desktop.`
    readonly property string manyHeading: t`Many points`
    readonly property string manyIntro: t`Points are generated in Rust, passed to the chart as columns, and moved every frame. With reduced motion enabled, they move twice a second instead.`
    readonly property string benchHeading: t`Benchmarks`
    readonly property string benchIntro: t`Results from the benchmark suite, comparing Ljos.Charts against Apache ECharts in the same browser. The numbers below are reported as measured.`
    readonly property string rerunIntro: t`To run these benchmarks yourself from a checkout of ljos-charts:`
    readonly property string rerun: "cargo build --release -p ljos_charts --features bench --bin bench\nmise run web:dev &\nLJOS_UI_DIR=../ljos-ui node bench/run.mjs --rounds 3\nnode bench/summary.mjs"
}
