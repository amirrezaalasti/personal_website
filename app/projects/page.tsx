import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import ProjectCard from "@/components/ProjectCard";
import projects from "@/data/projects.json";
import publications from "@/data/publications.json";

export default function Projects() {
  return (
    <main className="min-h-screen flex flex-col">
      <Navbar />
      
      <div className="flex-grow pt-32 pb-20 px-4">
        <div className="max-w-7xl mx-auto space-y-12">
          <div className="text-center space-y-4">
            <h1 className="text-4xl md:text-5xl font-bold text-gray-900 dark:bg-clip-text dark:text-transparent dark:bg-gradient-to-r dark:from-blue-400 dark:to-purple-400">
              Projects
            </h1>
            <p className="text-gray-800 dark:text-gray-400 max-w-2xl mx-auto font-medium">
              A collection of my work in AI, Data Science, and Software Engineering.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {projects.map((project, index) => (
              <ProjectCard key={index} {...project} />
            ))}
          </div>

          {/* Publications Section */}
          <div className="pt-16 space-y-8">
            <h2 className="text-center text-3xl font-bold text-gray-900 dark:bg-clip-text dark:text-transparent dark:bg-gradient-to-r dark:from-blue-400 dark:to-purple-400">
              Research Contributions
            </h2>
            <div className="space-y-4">
              {publications.map((pub, index) => (
                <div key={index} className="glass-card rounded-xl p-6 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                  <div className="min-w-0 flex-1">
                    <h3 className="text-xl font-bold text-gray-900 dark:text-white mb-1">{pub.title}</h3>
                    {pub.authors && (
                      <div className="text-gray-700 dark:text-gray-300 text-sm font-medium mb-1">{pub.authors}</div>
                    )}
                    <div className="text-gray-800 dark:text-gray-400 text-sm font-medium leading-relaxed">{pub.venue} &middot; {pub.year}</div>
                  </div>
                  <div className="flex flex-wrap gap-2 shrink-0">
                    {pub.link && (
                    <a
                      href={pub.link}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-6 py-2 rounded-full bg-black/[0.06] dark:bg-white/5 hover:bg-black/10 dark:hover:bg-white/10 text-blue-800 dark:text-blue-400 text-sm font-semibold transition-colors whitespace-nowrap"
                    >
                      {"linkLabel" in pub && pub.linkLabel ? pub.linkLabel : "View Paper"}
                    </a>
                    )}
                    {"extraLinks" in pub &&
                      Array.isArray(pub.extraLinks) &&
                      pub.extraLinks.map((extra: { label: string; url: string }, i: number) => (
                        <a
                          key={i}
                          href={extra.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-6 py-2 rounded-full bg-black/5 dark:bg-white/5 hover:bg-black/10 dark:hover:bg-white/10 text-gray-900 dark:text-gray-200 text-sm font-medium transition-colors whitespace-nowrap border border-black/10 dark:border-white/10"
                        >
                          {extra.label}
                        </a>
                      ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      <Footer />
    </main>
  );
}
