import { lazy, Suspense } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { ThemeProvider } from "next-themes";
import { Analytics } from "@vercel/analytics/react";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import Index from "./pages/Index.tsx";
import { Navbar } from "./components/Navbar.tsx";

// The home page is in the main bundle; every other page (with its editor, markdown renderer, …) loads
// when first opened
const ArticlePage = lazy(() => import("./pages/ArticlePage.tsx"));
const WritePage = lazy(() => import("./pages/WritePage.tsx"));
const LoginPage = lazy(() => import("./pages/LoginPage.tsx"));
const SettingsPage = lazy(() => import("./pages/SettingsPage.tsx"));
const TagPage = lazy(() => import("./pages/TagPage.tsx"));
const ProfilePage = lazy(() => import("./pages/ProfilePage.tsx"));
const NotificationsPage = lazy(() => import("./pages/NotificationsPage.tsx"));
const SavedPage = lazy(() => import("./pages/SavedPage.tsx"));
const AboutPage = lazy(() => import("./pages/AboutPage.tsx"));
const NotFound = lazy(() => import("./pages/NotFound.tsx"));

const queryClient = new QueryClient();

const App = () => (
  <ThemeProvider attribute="class" defaultTheme="dark" enableSystem={false}>
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <Toaster />
        <Sonner />
        <Analytics />
        <BrowserRouter>
          <div className="min-h-screen bg-background">
            <Navbar />
            <Suspense fallback={<div className="min-h-[60vh]" aria-busy="true" />}>
            <Routes>
            <Route path="/" element={<Index />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="/post/:id/*" element={<ArticlePage />} />
            {/* Short link: /p/<chain id> for the owner's own posts; older /p/<id>/<slug> links are swapped for it */}
            <Route path="/p/:postId/:slug?" element={<ArticlePage />} />
            <Route path="/write" element={<WritePage />} />
            <Route path="/tag/:tag" element={<TagPage />} />
            <Route path="/user/:username" element={<ProfilePage />} />
            <Route path="/notifications" element={<NotificationsPage />} />
            <Route path="/saved" element={<SavedPage />} />
            <Route path="/about" element={<AboutPage />} />
            {/* Old community-site URLs */}
            <Route path="/community/*" element={<Navigate to="/about" replace />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
            </Suspense>
          </div>
        </BrowserRouter>
      </TooltipProvider>
    </QueryClientProvider>
  </ThemeProvider>
);

export default App;
