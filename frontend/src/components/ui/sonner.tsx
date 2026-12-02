import { Toaster as Sonner } from "sonner";

type ToasterProps = React.ComponentProps<typeof Sonner>;

const Toaster = (props: ToasterProps) => (
  <Sonner
    position="bottom-center"
    toastOptions={{
      classNames: {
        toast: "rounded-full bg-ink text-white border-0 shadow-soft px-5 py-3 text-sm font-medium",
        description: "text-white/70",
      },
    }}
    {...props}
  />
);

export { Toaster };
