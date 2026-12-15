import React, { useState, useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import { motion } from "framer-motion";
import { Search, SlidersHorizontal, X, Archive, Sparkles, Heart } from "lucide-react";
import TemplateCard from "../components/TemplateCard";
import { Input } from "../components/ui/input";
import { TEMPLATE_SUITES } from "../data/suitesConfig";

export const OCCASIONS = [
  { id: "all", label: "✨ All Keepsakes", emoji: "✨" },
  { id: "birthday", label: "🎂 Birthday", emoji: "🎂" },
  { id: "anniversary", label: "🥂 Anniversary", emoji: "🥂" },
  { id: "romantic", label: "🌸 Romantic Love", emoji: "🌸" },
];

export default function MarketplacePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialOccasion = searchParams.get("occasion") || "all";
  const showOwnerArchiveToggle = searchParams.get("drafts") === "owner";

  const [search, setSearch] = useState("");
  const [selectedOccasion, setSelectedOccasion] = useState(initialOccasion);
  const [viewTab, setViewTab] = useState("published"); // "published" | "archived"

  // Sync state if URL query changes
  useEffect(() => {
    const urlOcc = searchParams.get("occasion");
    if (urlOcc && OCCASIONS.some((o) => o.id === urlOcc)) {
      setSelectedOccasion(urlOcc);
    }
  }, [searchParams]);

  const handleSelectOccasion = (occId) => {
    setSelectedOccasion(occId);
    if (occId === "all") {
      searchParams.delete("occasion");
      setSearchParams(searchParams, { replace: true });
    } else {
      searchParams.set("occasion", occId);
      setSearchParams(searchParams, { replace: true });
    }
  };

  const publishedSuites = TEMPLATE_SUITES.filter((s) => !s.archived);
  const archivedSuites = TEMPLATE_SUITES.filter((s) => s.archived);

  const currentPool = viewTab === "archived" ? archivedSuites : publishedSuites;

  const filteredSuites = currentPool.filter((suite) => {
    const matchesOccasion =
      selectedOccasion === "all" ||
      suite.occasion?.toLowerCase() === selectedOccasion.toLowerCase() ||
      suite.category?.toLowerCase().includes(selectedOccasion.toLowerCase());

    const matchesSearch =
      search.trim() === "" ||
      suite.title.toLowerCase().includes(search.toLowerCase()) ||
      suite.category.toLowerCase().includes(search.toLowerCase()) ||
      suite.subtitle.toLowerCase().includes(search.toLowerCase()) ||
      (suite.occasionBadge && suite.occasionBadge.toLowerCase().includes(search.toLowerCase()));

    return matchesOccasion && matchesSearch;
  });

  return (
    <div className="min-h-screen bg-[#0a0507] text-[#f5e6d3] font-sans antialiased selection:bg-[#d48b95]/30 selection:text-[#f5e6d3]">
      {/* Top Header */}
      <section className="relative overflow-hidden bg-luxe-radial pt-14 pb-12 lg:pt-16 lg:pb-16">
        <div className="mx-auto max-w-[1400px] px-4 sm:px-6 lg:px-10 space-y-4">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-[#dfc19c]/25 bg-[#140a0f] text-[#dfc19c] text-xs font-semibold tracking-widest uppercase">
            <Sparkles className="size-3 text-[#ff7395]" />
            <span>KEEPSAKES BY OCCASION</span>
          </div>

          <h1 className="font-serif text-3xl sm:text-5xl text-white font-medium">
            {viewTab === "archived"
              ? `${archivedSuites.length} archived studio draft${archivedSuites.length === 1 ? "" : "s"}.`
              : selectedOccasion !== "all"
              ? `${OCCASIONS.find((o) => o.id === selectedOccasion)?.label} Keepsakes`
              : "Handcrafted Digital Keepsakes"}
          </h1>

          <p className="max-w-xl text-sm leading-relaxed text-[#c5b0a5] sm:text-base">
            {selectedOccasion === "birthday"
              ? "Celebrate another magical year with realistic cake candle blow-out, secret wish jar, chapters of life, and surprise gift box."
              : selectedOccasion === "anniversary"
              ? "Relive your journey together with warm playful teasing, sweet habits, continuous soundtrack playback, and proposing all over again."
              : selectedOccasion === "romantic"
              ? "Express deep love with soft starry skies, Garden of Love rose picker, animated love letters, and 3D polaroid memories."
              : "Every keepsake arrives fully designed, interactive, and customizable with your personal words, photos, and music."}
          </p>
        </div>
      </section>

      {/* Occasion Filter Bar */}
      <div className="relative lg:sticky lg:top-20 z-40 border-y border-[#dfc19c]/15 bg-[#0a0507]/95 backdrop-blur-xl py-3.5 sm:py-4 shadow-xl">
        <div className="mx-auto max-w-[1400px] px-4 sm:px-6 lg:px-10">
          <div className="flex flex-col gap-3 sm:gap-4 lg:flex-row lg:items-center lg:justify-between">
            {/* Search Input */}
            <div className="relative w-full lg:w-80">
              <Search className="absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-[#dfc19c]/50" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search birthday, anniversary, romance…"
                className="h-10 sm:h-11 border-[#dfc19c]/20 bg-[#140a0f] pl-10 text-xs sm:text-sm text-[#f5e6d3] placeholder:text-[#c5b0a5]/50 focus-visible:border-[#e8b4b8]/50 focus-visible:ring-1 focus-visible:ring-[#e8b4b8]/50 rounded-xl"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#dfc19c]/60 hover:text-[#f5e6d3]"
                >
                  <X className="size-4" />
                </button>
              )}
            </div>

            {/* Occasion Filter Pills (Horizontal scrollable on mobile) */}
            <div className="-mx-3 flex items-center gap-2 overflow-x-auto px-3 py-2.5 scrollbar-none w-auto lg:w-auto">
              <SlidersHorizontal className="size-4 shrink-0 text-[#dfc19c]/40 mr-1 hidden sm:block" />
              <div className="flex items-center gap-2.5 flex-nowrap shrink-0">
                {OCCASIONS.map((occ) => {
                  const isSelected = selectedOccasion === occ.id;
                  const count =
                    occ.id === "all"
                      ? currentPool.length
                      : currentPool.filter(
                          (s) =>
                            s.occasion?.toLowerCase() === occ.id ||
                            s.category?.toLowerCase().includes(occ.id)
                        ).length;

                  return (
                    <button
                      key={occ.id}
                      type="button"
                      onClick={() => handleSelectOccasion(occ.id)}
                      className={`h-9 sm:h-10 whitespace-nowrap rounded-full border px-3.5 sm:px-4.5 text-xs font-semibold tracking-wide transition-all duration-200 shrink-0 cursor-pointer flex items-center gap-1.5 ${
                        isSelected
                          ? "border-[#ffb8ce] bg-gradient-to-r from-[#e61e5c]/30 via-[#d48b95]/40 to-[#e8b4b8]/30 text-white shadow-[0_0_18px_rgba(230,30,92,0.35)] ring-1 ring-[#ffb8ce]/35"
                          : "border-[#dfc19c]/20 bg-[#140a0f]/80 text-[#c5b0a5] hover:border-[#dfc19c]/40 hover:text-[#f5e6d3]"
                      }`}
                    >
                      <span>{occ.label}</span>
                      <span
                        className={`text-[0.65rem] px-1.5 py-0.2 rounded-full ${
                          isSelected
                            ? "bg-[#ff7395]/40 text-white"
                            : "bg-[#200d18] text-[#c5b0a5]/70"
                        }`}
                      >
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Grid */}
      <section className="mx-auto max-w-[1400px] px-4 sm:px-6 py-10 lg:px-10">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
          <p className="text-xs tracking-wide text-[#c5b0a5] font-mono">
            Showing {filteredSuites.length} keepsake{filteredSuites.length === 1 ? "" : "s"}
            {selectedOccasion !== "all" ? ` for ${OCCASIONS.find((o) => o.id === selectedOccasion)?.label}` : ""}
            {viewTab === "archived" ? " (Archived Drafts)" : ""}
          </p>

          {/* Owner Published / Archive Tab Switcher (Only visible in owner draft mode) */}
          {showOwnerArchiveToggle && (
            <div className="inline-flex items-center rounded-full border border-[#dfc19c]/20 bg-[#140a0f] p-1 text-xs">
              <button
                type="button"
                onClick={() => setViewTab("published")}
                className={`px-3.5 py-1 rounded-full transition-all cursor-pointer ${
                  viewTab === "published"
                    ? "bg-[#d48b95] text-[#0a0507] font-semibold shadow-md"
                    : "text-[#c5b0a5] hover:text-white"
                }`}
              >
                Published ({publishedSuites.length})
              </button>
              <button
                type="button"
                onClick={() => setViewTab("archived")}
                className={`px-3.5 py-1 rounded-full transition-all cursor-pointer flex items-center gap-1.5 ${
                  viewTab === "archived"
                    ? "bg-[#351824] text-[#e8b4b8] font-semibold border border-[#e8b4b8]/30"
                    : "text-[#c5b0a5] hover:text-white"
                }`}
                title="Owner view: Drafts stored safely in archive"
              >
                <Archive className="size-3 text-[#e8b4b8]" />
                <span>Archived Drafts</span>
                <span className="text-[0.65rem] px-1.5 py-0.2 rounded-full bg-[#1b0b14] border border-[#dfc19c]/20 text-[#dfc19c]">
                  {archivedSuites.length}
                </span>
              </button>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 lg:gap-8">
          {filteredSuites.map((suite, index) => (
            <TemplateCard key={suite.id} template={suite} index={index} />
          ))}
        </div>

        {filteredSuites.length === 0 && (
          <div className="rounded-2xl border border-[#dfc19c]/15 bg-[#140a0f] p-12 text-center my-12 space-y-4">
            <Heart className="size-10 text-[#d48b95]/50 mx-auto animate-pulse" />
            <p className="font-serif text-xl text-[#f5e6d3]">No keepsakes match this filter yet</p>
            <p className="text-xs text-[#c5b0a5]">Try searching for something else or reset your filter.</p>
            <button
              type="button"
              onClick={() => {
                setSearch("");
                handleSelectOccasion("all");
              }}
              className="mt-4 inline-flex h-10 items-center justify-center rounded-full bg-[#d48b95] px-6 text-xs font-semibold text-[#0a0507] hover:bg-[#e8b4b8] cursor-pointer"
            >
              Show all keepsakes
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
