require_relative "config/application"
Rails.application.config.yjit = false
Rails.application.initialize!
# The site's path on GitHub Pages; Rack passes it on as SCRIPT_NAME.
map(ENV.fetch("BASE_PATH", "/")) { run Rails.application }
