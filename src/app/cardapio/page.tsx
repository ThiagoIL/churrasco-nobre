import { loadMenu } from "@/lib/menu";
import { MenuApp } from "@/app/cardapio/menu-app";

export const metadata = { title: "Cardápio" };

export default async function MenuPage() {
  const menu = await loadMenu();
  if (!menu.available) {
    return (
      <main className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center gap-3 px-6 text-center">
        <img src="/logo-640.jpg" alt={menu.companyName} width={120} height={120} className="size-28 rounded-full" />
        <h1 className="text-2xl">{menu.companyName}</h1>
        <p className="text-muted">O cardápio online não está disponível no momento.</p>
      </main>
    );
  }
  return <MenuApp menu={menu} />;
}
