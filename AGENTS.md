# Frontend guidance

## Visual design rules

- Keep existing visual effects unless Brian explicitly asks to change them. Functional work must preserve the design.
- Extend the existing components. Ask Brian before replacing a component, renderer or chart implementation.
- For every visual change, capture before-and-after screenshots on phone and desktop at matching widths, theme, location, day and state. List every visible difference and identify whether Brian requested it. Include toggle states and interactions that change the design.
- If functionality conflicts with an existing effect, ask Brian first. Describe the conflict and wait for his decision before removing or changing the effect.

### Effects to protect

- Preserve measured line colors, horizontal temperature gradients, under-line transparency, smooth curves, real gaps, estimated dashes, stroke widths, hover glows and emphasis. The lighter forecast area follows the dashed series. With Feels Like on, only the orange series gets an area. Keep the secondary temperature line gray.
- Preserve the single left-to-right clip, fixed dash pattern, rising bars, timed badge and Now fades, and reduced-motion behavior. Open, day change and Feels Like changes replay the entrance. Taps and data refreshes do not.
- Preserve wind gust diamonds, borders and peak badge, precipitation gradients and cumulative fade, snow gradients, trace visibility, sunshine colors, night shading, cutoff, tick alignment and outside selection outline.
- Protect light and dark palettes, soft grids, axis type, legend samples, label offsets, fonts, weights, zoom, crosshairs, tooltips and keyboard interaction.
- Keep card gradients, shadows, radii, outlines, responsive padding, chart heights, summary layout, toggle transitions and modal entrance and close effects.
- Reuse the chart components and shared styles in `src/utils/chartDesign.ts`, motion policy in `src/utils/chartMotion.ts`, and ECharts lifecycle in `src/components/ModalChart.tsx`. Verify motion in the running preview, including reduced motion, since screenshots alone cannot show it.
