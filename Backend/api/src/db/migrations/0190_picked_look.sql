-- The shipped look follows the picked design exactly, and its dark version keeps the page, the cards and the sidebar
-- apart. The seed only inserts a missing brand row, so an existing database keeps the old values without this. Only
-- brands whose colours are still exactly the shipped ones change; colours someone chose are left alone.
SELECT set_config('app.scope_type', 'platform', true);
--> statement-breakpoint
UPDATE brands
SET brand = jsonb_set(brand, '{colors}', brand->'colors' || '{"borderStrong": "#77857A", "warning": "#9A5200"}'),
    version = version + 1,
    updated_at = now()
WHERE brand->'colors' = '{"background": "#F4F6F3", "surface": "#FFFFFF", "surfaceMuted": "#EDF1EC", "surfaceElevated": "#FFFFFF", "overlay": "rgba(15,32,25,0.42)", "border": "#DDE4DC", "borderStrong": "#74827A", "text": "#13211B", "textMuted": "#46564D", "textSubtle": "#5C6B62", "primary": "#0B6B4F", "primaryHover": "#085540", "primaryForeground": "#FFFFFF", "primarySubtle": "#E3F1EB", "ring": "#0B6B4F", "success": "#1A7339", "successSubtle": "#E6F5EA", "successForeground": "#FFFFFF", "warning": "#945000", "warningSubtle": "#FDF1DC", "warningForeground": "#FFFFFF", "danger": "#B3261E", "dangerSubtle": "#FDECEB", "dangerForeground": "#FFFFFF", "info": "#1F5FA8", "infoSubtle": "#E8F1FB", "infoForeground": "#FFFFFF", "sidebar": "#0F2E25", "sidebarForeground": "#E4EFE9", "sidebarMuted": "#9DB8AC", "sidebarHover": "#173D31", "sidebarActive": "#1F4C3C", "sidebarActiveForeground": "#FFFFFF", "sidebarBorder": "#1D4336", "chart1": "#0B6B4F", "chart2": "#A87420", "chart3": "#2F6FB2", "chart4": "#8A4B7D", "chart5": "#C4553A", "chart6": "#5E7F2E"}'::jsonb;
--> statement-breakpoint
UPDATE brands
SET brand = jsonb_set(brand, '{darkColors}', brand->'darkColors' || '{"background": "#0F1110", "surface": "#1C1F1D", "surfaceMuted": "#252A27", "surfaceElevated": "#2A2F2C", "border": "#363C39", "borderStrong": "#7C8681", "text": "#EAEDEC", "textMuted": "#B4BBB7", "textSubtle": "#9AA29E", "primaryForeground": "#09271C", "primarySubtle": "#193D30", "sidebar": "#0F2E25", "sidebarMuted": "#9DB8AC", "sidebarHover": "#173D31", "sidebarActive": "#1F4C3C", "sidebarBorder": "#1D4336"}'),
    version = version + 1,
    updated_at = now()
WHERE brand->'darkColors' = '{"background": "#0B1712", "surface": "#11201A", "surfaceMuted": "#182A22", "surfaceElevated": "#1B2F27", "overlay": "rgba(3,10,7,0.72)", "border": "#25392F", "borderStrong": "#6E857A", "text": "#E6EFEA", "textMuted": "#A9BBB1", "textSubtle": "#8FA398", "primary": "#5CC7A0", "primaryHover": "#82D9B9", "primaryForeground": "#06261B", "primarySubtle": "#16382C", "ring": "#5CC7A0", "success": "#6BD38A", "successSubtle": "#12301D", "successForeground": "#06260F", "warning": "#F0B75A", "warningSubtle": "#33270F", "warningForeground": "#261902", "danger": "#F58A80", "dangerSubtle": "#371B19", "dangerForeground": "#2B0705", "info": "#7DB6F2", "infoSubtle": "#13293F", "infoForeground": "#041C33", "sidebar": "#081410", "sidebarForeground": "#E4EFE9", "sidebarMuted": "#93AC9F", "sidebarHover": "#11241C", "sidebarActive": "#1B3A2E", "sidebarActiveForeground": "#FFFFFF", "sidebarBorder": "#182C23", "chart1": "#5CC7A0", "chart2": "#E0B060", "chart3": "#7DB6F2", "chart4": "#CF9AC5", "chart5": "#F09A82", "chart6": "#A9CC74"}'::jsonb;
--> statement-breakpoint
UPDATE brands
SET brand = jsonb_set(brand, '{radius}', '"9px"'),
    version = version + 1,
    updated_at = now()
WHERE is_platform_default AND brand->>'radius' = '8px';
--> statement-breakpoint
SELECT set_config('app.scope_type', '', true);
