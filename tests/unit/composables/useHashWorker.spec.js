import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { defineComponent, h, reactive, ref } from 'vue'
import { useHashWorker } from '@/composables/useHashWorker'

/** Fake worker: records posted messages; tests push replies with reply(). */
class FakeWorker {
  static instances = []

  constructor(url, options) {
    this.url = String(url)
    this.options = options
    this.posted = []
    this.terminated = false
    this.onmessage = null
    FakeWorker.instances.push(this)
  }

  postMessage(message) {
    // Real workers structured-clone messages; Vue proxies cannot be cloned
    structuredClone(message)
    this.posted.push(message)
  }

  terminate() {
    this.terminated = true
  }

  reply(...data) {
    this.onmessage?.({ data })
  }
}

const file = (name, size) => new File([new Uint8Array(size)], name)

describe('useHashWorker', () => {
  let originalWorker

  beforeEach(() => {
    originalWorker = global.Worker
    global.Worker = FakeWorker
    FakeWorker.instances = []
  })

  afterEach(() => {
    global.Worker = originalWorker
  })

  it('starts idle and creates no worker until hashing starts', () => {
    const { isLoading, progressPercent } = useHashWorker()
    expect(isLoading.value).toBe(false)
    expect(progressPercent.value).toBe(0)
    expect(FakeWorker.instances).toHaveLength(0)
  })

  it('creates an ES module worker and posts a HASH message', () => {
    const { hashFiles, isLoading } = useHashWorker()
    const files = [file('a', 10)]
    hashFiles(files, ['sha256'])

    const [worker] = FakeWorker.instances
    expect(worker.url).toContain('hashWorker.js')
    expect(worker.options).toEqual({ type: 'module' })
    expect(worker.posted).toEqual([['HASH', files, ['sha256']]])
    expect(isLoading.value).toBe(true)
  })

  it('posts plain copies of reactive arrays', () => {
    const { hashFiles } = useHashWorker()
    const files = ref([file('a', 1)])
    const algorithms = reactive(['md5', 'sha256'])

    expect(() => hashFiles(files.value, algorithms)).not.toThrow()
    expect(FakeWorker.instances[0].posted[0][2]).toEqual(['md5', 'sha256'])
  })

  it('reports a message that cannot be posted as an error for every file', () => {
    const onError = vi.fn()
    global.Worker = class extends FakeWorker {
      postMessage() { throw new Error('clone failed') }
    }
    const { hashFiles, isLoading } = useHashWorker(null, onError)
    hashFiles([file('a', 1), file('b', 1)], ['sha256'])

    expect(onError.mock.calls).toEqual([['clone failed', 0], ['clone failed', 1]])
    expect(isLoading.value).toBe(false)
  })

  it('does nothing without files or algorithms', () => {
    const { hashFiles, isLoading } = useHashWorker()
    hashFiles([], ['sha256'])
    hashFiles([file('a', 1)], [])
    expect(FakeWorker.instances).toHaveLength(0)
    expect(isLoading.value).toBe(false)
  })

  it('tracks overall progress across files', () => {
    const { hashFiles, progress, progressPercent } = useHashWorker()
    hashFiles([file('a', 100), file('b', 300)], ['sha256'])
    const [worker] = FakeWorker.instances

    expect(progress.value).toEqual({ fileIndex: 0, fileCount: 2, bytesHashed: 0, totalBytes: 400 })
    worker.reply('PROGRESS', 0, 100, 100)
    expect(progressPercent.value).toBe(25)
    worker.reply('PROGRESS', 1, 100, 300)
    expect(progress.value.fileIndex).toBe(1)
    expect(progressPercent.value).toBe(50)
  })

  it('delivers each file result and finishes on DONE', () => {
    const onSuccess = vi.fn()
    const onComplete = vi.fn()
    const { hashFiles, isLoading, progressPercent } = useHashWorker(onSuccess, null, { onComplete })
    hashFiles([file('a', 4)], ['sha256'])
    const [worker] = FakeWorker.instances

    worker.reply('HASH', 0, { sha256: 'abc' })
    expect(onSuccess).toHaveBeenCalledWith(0, { sha256: 'abc' })
    expect(isLoading.value).toBe(true)

    worker.reply('DONE')
    expect(isLoading.value).toBe(false)
    expect(progressPercent.value).toBe(100)
    expect(onComplete).toHaveBeenCalledTimes(1)
  })

  it('passes worker errors with the file index', () => {
    const onError = vi.fn()
    const { hashFiles } = useHashWorker(null, onError)
    hashFiles([file('a', 1)], ['sha256'])

    FakeWorker.instances[0].reply('ERROR', 'Read failed', 'HASH', 0)
    expect(onError).toHaveBeenCalledWith('Read failed', 0)
  })

  it('cancel terminates the worker and resets state', () => {
    const { hashFiles, cancel, isLoading, progress } = useHashWorker()
    hashFiles([file('a', 10)], ['sha256'])
    const [worker] = FakeWorker.instances

    cancel()
    expect(worker.terminated).toBe(true)
    expect(isLoading.value).toBe(false)
    expect(progress.value.totalBytes).toBe(0)
  })

  it('cancels a run in progress when a new one starts', () => {
    const { hashFiles } = useHashWorker()
    hashFiles([file('a', 10)], ['sha256'])
    hashFiles([file('b', 10)], ['md5'])

    expect(FakeWorker.instances).toHaveLength(2)
    expect(FakeWorker.instances[0].terminated).toBe(true)
    expect(FakeWorker.instances[1].posted[0][2]).toEqual(['md5'])
  })

  it('terminates the worker when the component unmounts', () => {
    let api
    const wrapper = mount(defineComponent({
      setup() {
        api = useHashWorker()
        return () => h('div')
      },
    }))
    api.hashFiles([file('a', 1)], ['sha256'])
    wrapper.unmount()
    expect(FakeWorker.instances[0].terminated).toBe(true)
  })
})
