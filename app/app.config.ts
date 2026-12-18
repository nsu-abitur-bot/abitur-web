export default defineAppConfig({
  ui: {
    colors: { primary: "green", neutral: "slate" },
    button: { slots: { base: "rounded-xl font-medium" }, defaultVariants: { size: "sm" } },
    input: { slots: { base: "rounded-xl" } },
    select: { slots: { base: "rounded-xl" } },
    textarea: { slots: { base: "rounded-xl" } },
  },
})
