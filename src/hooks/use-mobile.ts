import * as React from "react"

const MOBILE_BREAKPOINT = 768

export function useIsMobile() {
  const [isMobile, setIsMobile] = React.useState<boolean | undefined>(undefined)

  React.useEffect(() => {
    const mql = window.matchMedia(`(max-width: ${MOBILE_BREAKPOINT - 1}px)`)
    const onChange = () => {
      setIsMobile(window.innerWidth < MOBILE_BREAKPOINT)
    }
    mql.addEventListener("change", onChange)
    // Diferido a microtask (react-hooks/set-state-in-effect): el valor
    // inicial se aplica sin cascada síncrona; `change` cubre el resto.
    const t = setTimeout(onChange, 0)
    return () => {
      clearTimeout(t)
      mql.removeEventListener("change", onChange)
    }
  }, [])

  return !!isMobile
}
