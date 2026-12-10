-- The apps on the home cluster, registered once. Everything here can be changed afterwards in Admin → Apps and
-- Admin → Defaults. `roles` are the choices in docs/app-migration.md, the most powerful first.
INSERT INTO "apps" ("key", "name", "description", "url", "icon", "kind", "roles", "position") VALUES
	('homecal', 'Calendar', 'The family calendar', 'http://homecal.arch.internal', 'calendar', 'app', '{admin,member}', 10),
	('homework', 'Homework', 'School work, grades and messages', 'http://homework.arch.internal', 'book', 'app', '{parent,child}', 20),
	('homeparentcontrol', 'Parental control', 'Screen time rules for the Macs', 'http://homeparentcontrol.arch.internal', 'shield', 'app', '{parent}', 30),
	('homenews', 'News', 'News, ranked and summarized', 'http://homenews.arch.internal', 'news', 'app', '{}', 40),
	('homestorm', 'Homestorm', 'Brainstorm with several AI models', 'http://homestorm.arch.internal', 'message', 'app', '{}', 50),
	('argocd', 'Argo CD', 'What runs on the cluster', 'http://argocd.arch.internal', 'deploy', 'link', '{}', 60),
	('grafana', 'Grafana', 'Logs', 'http://grafana.arch.internal', 'chart', 'link', '{}', 70)
ON CONFLICT ("key") DO NOTHING;
--> statement-breakpoint
-- What a new Parent or Kid starts with. homenews and homestorm stay closed until someone is given access.
INSERT INTO "access_defaults" ("family_role", "app_key", "role") VALUES
	('parent', 'homecal', 'member'),
	('parent', 'homework', 'parent'),
	('parent', 'homeparentcontrol', 'parent'),
	('kid', 'homecal', 'member'),
	('kid', 'homework', 'child')
ON CONFLICT DO NOTHING;
