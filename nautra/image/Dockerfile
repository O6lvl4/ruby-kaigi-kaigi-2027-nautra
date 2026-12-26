# The guide's Rails application on the stock Ruby image: nothing here is built for WebAssembly.
FROM docker.io/library/ruby:4.0.7-alpine AS build
RUN apk add --no-cache build-base yaml-dev
WORKDIR /app
COPY nautra/image/Gemfile .
RUN bundle install && rm -rf /usr/local/bundle/cache
FROM docker.io/library/ruby:4.0.7-alpine
RUN apk add --no-cache yaml tzdata
COPY --from=build /usr/local/bundle /usr/local/bundle
WORKDIR /app
COPY --from=build /app/Gemfile /app/Gemfile.lock ./
COPY config config
COPY nautra/image/config.ru .
COPY nautra/image/boot.rb config/boot.rb
COPY db db
COPY app/controllers app/controllers
COPY app/helpers app/helpers
COPY app/models app/models
COPY app/views app/views
ENV RAILS_ENV=production GUIDE_ONLY=1
EXPOSE 3000
CMD ["bundle", "exec", "puma", "-t", "1:1", "-b", "tcp://0.0.0.0:3000"]
