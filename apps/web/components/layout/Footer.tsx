export function Footer() {
  return (
    <footer className="border-t border-ink-100 bg-white">
      <div className="mx-auto max-w-7xl px-4 py-8 text-sm text-ink-600 flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
        <span>© {new Date().getFullYear()} سوق. جميع الحقوق محفوظة.</span>
        <div className="flex gap-4">
          <a href="#" className="hover:text-ink-900">سياسة الخصوصية</a>
          <a href="#" className="hover:text-ink-900">شروط الاستخدام</a>
          <a href="#" className="hover:text-ink-900">تواصل معنا</a>
        </div>
      </div>
    </footer>
  );
}
