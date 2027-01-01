---
title: Shared Files
description: Lando shares your application codebase, SSH directory and lando configuration into every container so you can have a predictable and stable setup.
---

# Shared Files

While you can also share in additional files and directories via Docker volumes (see [service overrides](../services/lando-3.md)), we share a few useful host directories into each service by default.

| Host Location | Container Location |
| -- | -- |
| `/path/to/my/app` | `/app` |
| `$HOME/.ssh` | `/user/.ssh` |
| `$HOME/.gitconfig` | `/user/.gitconfig` |
| `lando.config.userConfRoot` | `/lando` |

**NOTE:** Unless you've configured a custom `lando` bootstrap, `lando.config.userConfRoot` should resolve to `$HOME/.lando`.

### Sharing your whole home directory

By default, `api: 3` services only get your `~/.ssh` and, if it exists, your `~/.gitconfig`. Changes made with `git config --global` inside a service stay in that service. If your services need other files from your home directory, you can share all of it as `/user` in your [global config](./global.md):

```yaml
homeMount: true
```

If you only need a single file, mount just that one with a [service override](../services/lando-3.md):

```yaml
services:
  appserver:
    overrides:
      volumes:
        - ~/.npmrc:/user/.npmrc
```

If you are looking for ways to make file sharing more performant then make sure you also read the [performance docs](./performance.md).
