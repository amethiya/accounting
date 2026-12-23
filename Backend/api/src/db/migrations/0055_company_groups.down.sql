-- Down for 0055_company_groups. Removes people's groups and their report adjustments; no company's books are touched.
DROP TABLE IF EXISTS company_group_adjustment_lines;
DROP TABLE IF EXISTS company_group_adjustments;
DROP TABLE IF EXISTS company_group_members;
DROP TABLE IF EXISTS company_groups;
